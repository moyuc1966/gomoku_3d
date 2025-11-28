"use client"

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"

const BOARD_SIZE = 15
const CELL_SIZE = 1
const STONE_RADIUS = 0.45

export default function GomokuGame() {
  const containerRef:any = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.Camera | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const boardGroupRef = useRef<THREE.Group | null>(null)
  const stonesRef = useRef<THREE.Mesh[][]>([])
  const gameStateRef = useRef<(0 | 1 | 2)[][]>([])
  const playerRef = useRef<1 | 2>(1)
  const gameOverRef = useRef(false)
  const raycasterRef = useRef(new THREE.Raycaster())
  const mouseVectorRef = useRef(new THREE.Vector2())
  const victoryMeteorDoneRef = useRef(false)

  const [victoryData, setVictoryData] = useState<{ winner: string; show: boolean }>({ winner: "", show: false })

  const mouseRef = useRef({ x: 0, y: 0 })
  const isDraggingRef = useRef(false)
  const rotationRef = useRef({ x: 0, y: 0 })
  const targetRotationRef = useRef({ x: 0, y: 0 })
  const scaleRef = useRef(1)

  const meteorsRef = useRef<{ mesh: THREE.Mesh; velocity: THREE.Vector3; life: number; isVictoryMeteor?: boolean }[]>(
    [],
  )
  const particlesRef = useRef<{ mesh: THREE.Mesh; velocity: THREE.Vector3; life: number }[]>([])

  const shakeRef = useRef({ active: false, intensity: 0, duration: 0 })
  const victorySequenceRef = useRef({ started: false, meteorLaunched: false })

  useEffect(() => {
    if (!containerRef.current) return

    const width = containerRef.current.clientWidth
    const height = containerRef.current.clientHeight

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000)
    camera.position.set(0, 12, 12)
    camera.lookAt(0, 0, 0)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    containerRef.current.appendChild(renderer.domElement)
    rendererRef.current = renderer

    createCosmicBackground(scene)

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
    scene.add(ambientLight)

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
    directionalLight.position.set(20, 30, 20)
    directionalLight.castShadow = true
    directionalLight.shadow.mapSize.width = 2048
    directionalLight.shadow.mapSize.height = 2048
    directionalLight.shadow.camera.far = 100
    directionalLight.shadow.camera.left = -30
    directionalLight.shadow.camera.right = 30
    directionalLight.shadow.camera.top = 30
    directionalLight.shadow.camera.bottom = -30
    scene.add(directionalLight)

    const boardGroup = new THREE.Group()
    boardGroupRef.current = boardGroup
    scene.add(boardGroup)

    createBoard(boardGroup)

    const pickingPlane = new THREE.Mesh(
      new THREE.PlaneGeometry((BOARD_SIZE - 1) * CELL_SIZE + 2, (BOARD_SIZE - 1) * CELL_SIZE + 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }),
    )
    pickingPlane.rotation.x = -Math.PI / 2
    pickingPlane.position.y = 0
    boardGroup.add(pickingPlane)

    const stones: THREE.Mesh[][] = []
    stonesRef.current = stones
    for (let i = 0; i < BOARD_SIZE; i++) {
      stones[i] = []
      gameStateRef.current[i] = []
      for (let j = 0; j < BOARD_SIZE; j++) {
        stones[i][j] = createStone()
        stones[i][j].position.set(
          i * CELL_SIZE - (BOARD_SIZE - 1) * CELL_SIZE * 0.5,
          0.5,
          j * CELL_SIZE - (BOARD_SIZE - 1) * CELL_SIZE * 0.5,
        )
        stones[i][j].visible = false
        boardGroup.add(stones[i][j])
        gameStateRef.current[i][j] = 0
      }
    }

    const handleMouseDown = (e: MouseEvent) => {
      isDraggingRef.current = true
      mouseRef.current = { x: e.clientX, y: e.clientY }
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingRef.current) {
        const deltaX = e.clientX - mouseRef.current.x
        const deltaY = e.clientY - mouseRef.current.y
        targetRotationRef.current.y += deltaX * 0.01
        targetRotationRef.current.x += deltaY * 0.01
        mouseRef.current = { x: e.clientX, y: e.clientY }
      }
    }

    const handleMouseUp = () => {
      isDraggingRef.current = false
    }

    const handleMouseWheel = (e: WheelEvent) => {
      e.preventDefault()
      const zoomSpeed = 0.1
      if (e.deltaY > 0) {
        scaleRef.current = Math.max(0.5, scaleRef.current - zoomSpeed)
      } else {
        scaleRef.current = Math.min(3, scaleRef.current + zoomSpeed)
      }
    }

    const handleClick = (e: MouseEvent) => {
      if (isDraggingRef.current) return
      if (gameOverRef.current) return

      const rect = renderer.domElement.getBoundingClientRect()
      mouseVectorRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      mouseVectorRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1

      raycasterRef.current.setFromCamera(mouseVectorRef.current, camera)

      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
      const intersection = new THREE.Vector3()
      raycasterRef.current.ray.intersectPlane(plane, intersection)

      const localIntersection = intersection.clone()
      localIntersection.applyMatrix4(new THREE.Matrix4().copy(boardGroupRef.current!.matrixWorld).invert())

      const x = Math.round(localIntersection.x / CELL_SIZE + (BOARD_SIZE - 1) * 0.5)
      const z = Math.round(localIntersection.z / CELL_SIZE + (BOARD_SIZE - 1) * 0.5)

      if (x >= 0 && x < BOARD_SIZE && z >= 0 && z < BOARD_SIZE) {
        if (gameStateRef.current[x][z] === 0) {
          gameStateRef.current[x][z] = playerRef.current
          updateStoneDisplay(x, z)

          if (checkVictory(x, z, playerRef.current)) {
            gameOverRef.current = true
            const winner = playerRef.current === 1 ? "黑色" : "白色"
            setTimeout(() => {
              setVictoryData({ winner, show: true })
            }, 2000)
          } else {
            playerRef.current = playerRef.current === 1 ? 2 : 1
            showMessage(`当前玩家: ${playerRef.current === 1 ? "黑色" : "白色"}`)
          }
        }
      }
    }

    renderer.domElement.addEventListener("mousedown", handleMouseDown)
    renderer.domElement.addEventListener("mousemove", handleMouseMove)
    renderer.domElement.addEventListener("mouseup", handleMouseUp)
    renderer.domElement.addEventListener("click", handleClick)
    renderer.domElement.addEventListener("wheel", handleMouseWheel, {
      passive: false,
    })

    const animate = () => {
      requestAnimationFrame(animate)

      updateMeteors()
      updateParticles()
      updateBoardShake()

      rotationRef.current.x += (targetRotationRef.current.x - rotationRef.current.x) * 0.1
      rotationRef.current.y += (targetRotationRef.current.y - rotationRef.current.y) * 0.1

      if (boardGroupRef.current) {
        boardGroupRef.current.rotation.x = rotationRef.current.x
        boardGroupRef.current.rotation.y = rotationRef.current.y
      }

      const baseDistance = 20
      const distance = baseDistance * scaleRef.current
      cameraRef.current?.position.set(
        0,
        distance * Math.sin(rotationRef.current.x) + 5,
        distance * Math.cos(rotationRef.current.x),
      )
      cameraRef.current?.lookAt(0, 0, 0)

      rendererRef.current?.render(sceneRef.current!, cameraRef.current!)
    }

    animate()

    const handleResize = () => {
      const newWidth = containerRef.current?.clientWidth || width
      const newHeight = containerRef.current?.clientHeight || height
      const camera:any = cameraRef.current
      if (camera) {
        camera.aspect = newWidth / newHeight
        camera.updateProjectionMatrix()
      }
      rendererRef.current?.setSize(newWidth, newHeight)
    }

    window.addEventListener("resize", handleResize)

    return () => {
      window.removeEventListener("resize", handleResize)
      rendererRef.current?.domElement.removeEventListener("mousedown", handleMouseDown)
      rendererRef.current?.domElement.removeEventListener("mousemove", handleMouseMove)
      rendererRef.current?.domElement.removeEventListener("mouseup", handleMouseUp)
      rendererRef.current?.domElement.removeEventListener("click", handleClick)
      rendererRef.current?.domElement.removeEventListener("wheel", handleMouseWheel)
      rendererRef.current?.dispose()
      containerRef.current?.removeChild(rendererRef.current?.domElement)
    }
  }, [])

  function createCosmicBackground(scene: THREE.Scene) {
    const canvas = document.createElement("canvas")
    canvas.width = 512
    canvas.height = 512
    const ctx = canvas.getContext("2d")!

    const gradient = ctx.createLinearGradient(0, 0, 512, 512)
    gradient.addColorStop(0, "#030812")
    gradient.addColorStop(0.5, "#0a0f1e")
    gradient.addColorStop(1, "#050a15")
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 512, 512)

    const texture = new THREE.CanvasTexture(canvas)
    scene.background = texture

    const starsGeometry = new THREE.BufferGeometry()
    const starCount = 1000
    const positions = new Float32Array(starCount * 3)
    const sizes = new Float32Array(starCount)

    for (let i = 0; i < starCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 200
      positions[i * 3 + 1] = (Math.random() - 0.5) * 200
      positions[i * 3 + 2] = (Math.random() - 0.5) * 200
      sizes[i] = Math.random() * 0.5
    }

    starsGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3))
    starsGeometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1))

    const starsMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.3,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.8,
    })

    const stars = new THREE.Points(starsGeometry, starsMaterial)
    scene.add(stars)

    createMeteorShower()
  }

  function createMeteorShower() {
    const shootMeteor = () => {
      if (!sceneRef.current) return

      const startX = -80 + Math.random() * 20
      const startY = 80 + Math.random() * 40
      const startZ = -80 + Math.random() * 20

      const geometry = new THREE.SphereGeometry(0.2, 8, 8)
      const material = new THREE.MeshBasicMaterial({ color: 0xff4400 })
      const meteor = new THREE.Mesh(geometry, material)

      meteor.position.set(startX, startY, startZ)

      const velocity = new THREE.Vector3(0.3 + Math.random() * 0.2, -1 - Math.random() * 0.5, 0.3 + Math.random() * 0.2)

      sceneRef.current.add(meteor)
      meteorsRef.current.push({ mesh: meteor, velocity, life: 120 })

      setTimeout(shootMeteor, 800 + Math.random() * 1200)
    }

    shootMeteor()
  }

  function triggerMeteorStrike() {
    if (!sceneRef.current) return

    const startX = 80
    const startY = 100
    const startZ = -80

    const geometry = new THREE.SphereGeometry(2, 16, 16)
    const canvas = document.createElement("canvas")
    canvas.width = 128
    canvas.height = 128
    const ctx = canvas.getContext("2d")!

    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    gradient.addColorStop(0, "#ffff99")
    gradient.addColorStop(0.3, "#ffcc00")
    gradient.addColorStop(0.6, "#ff6600")
    gradient.addColorStop(1, "#cc0000")
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 128, 128)

    const texture = new THREE.CanvasTexture(canvas)
    const material = new THREE.MeshBasicMaterial({ map: texture}) // , emissive: 0xff6600 
    const meteor = new THREE.Mesh(geometry, material)

    meteor.position.set(startX, startY, startZ)

    const velocity = new THREE.Vector3(-1.2, -1.8, 1.2)
    sceneRef.current.add(meteor)

    meteorsRef.current.push({ mesh: meteor, velocity, life: 300, isVictoryMeteor: true })
  }

  function updateMeteors() {
    for (let i = meteorsRef.current.length - 1; i >= 0; i--) {
      const meteor = meteorsRef.current[i]
      meteor.mesh.position.add(meteor.velocity)
      meteor.mesh.rotation.x += 0.05
      meteor.mesh.rotation.y += 0.05
      meteor.life--

      if (meteor.isVictoryMeteor && meteor.mesh.position.y < 0) {
        createExplosion(new THREE.Vector3(0, 0, 0))
        sceneRef.current?.remove(meteor.mesh)
        victoryMeteorDoneRef.current = true
        meteorsRef.current.splice(i, 1)
        continue
      }

      if (meteor.life <= 0) {
        sceneRef.current?.remove(meteor.mesh)
        meteorsRef.current.splice(i, 1)
      }
    }
  }

  function createExplosion(position: THREE.Vector3) {
    for (let i = 0; i < 30; i++) {
      const geometry = new THREE.BoxGeometry(0.3, 0.3, 0.3)
      const color = Math.random() > 0.5 ? 0xff9900 : 0xffff00
      const material = new THREE.MeshBasicMaterial({ color })
      const particle = new THREE.Mesh(geometry, material)

      particle.position.copy(position)

      const angle = Math.random() * Math.PI * 2
      const speed = 0.3 + Math.random() * 0.4
      const velocity = new THREE.Vector3(Math.cos(angle) * speed, 0.4 + Math.random() * 0.3, Math.sin(angle) * speed)

      sceneRef.current?.add(particle)
      particlesRef.current.push({ mesh: particle, velocity, life: 80 })
    }

    stonesRef.current.forEach((row) => {
      row.forEach((stone) => {
        if (stone.visible) {
          const stoneDist = position.distanceTo(stone.position)
          if (stoneDist < 15) {
            const direction = new THREE.Vector3().subVectors(stone.position, position).normalize()
            const force = Math.max(0, 1 - stoneDist / 15)
            const stoneVelocity = direction.multiplyScalar(force * 0.3)
            stoneVelocity.y = force * 0.4

            stone.userData.velocity = stoneVelocity
            stone.userData.flying = true
            stone.userData.flyingTime = 0
          }
        }
      })
    })
  }

  function updateParticles() {
    for (let i = particlesRef.current.length - 1; i >= 0; i--) {
      const particle = particlesRef.current[i]
      particle.mesh.position.add(particle.velocity)
      particle.velocity.y -= 0.01
      particle.life--

      const material = particle.mesh.material as THREE.MeshBasicMaterial
      material.opacity = particle.life / 80

      if (particle.life <= 0) {
        sceneRef.current?.remove(particle.mesh)
        particlesRef.current.splice(i, 1)
      }
    }

    stonesRef.current.forEach((row) => {
      row.forEach((stone) => {
        if (stone.userData.flying) {
          stone.position.add(stone.userData.velocity)
          stone.userData.velocity.y -= 0.03
          stone.rotation.x += 0.15
          stone.rotation.y += 0.15

          stone.userData.flyingTime++
          if (stone.userData.flyingTime > 100) {
            stone.userData.flying = false
            stone.userData.flyingTime = 0
          }
        }
      })
    })
  }

  function createBoard(scene: THREE.Group) {
    const boardGeometry = new THREE.BoxGeometry((BOARD_SIZE - 1) * CELL_SIZE + 1, 0.2, (BOARD_SIZE - 1) * CELL_SIZE + 1)
    const boardMaterial = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.7,
      roughness: 0.2,
    })
    const board = new THREE.Mesh(boardGeometry, boardMaterial)
    board.castShadow = true
    board.receiveShadow = true
    board.position.y = -0.1
    scene.add(board)

    const lineColor = 0x000000
    for (let i = 0; i < BOARD_SIZE; i++) {
      const x1 = -((BOARD_SIZE - 1) * CELL_SIZE) * 0.5
      const x2 = (BOARD_SIZE - 1) * CELL_SIZE * 0.5
      const z = i * CELL_SIZE - (BOARD_SIZE - 1) * CELL_SIZE * 0.5

      const lineGeometry1 = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x1, 0, z),
        new THREE.Vector3(x2, 0, z),
      ])
      const line1 = new THREE.Line(lineGeometry1, new THREE.LineBasicMaterial({ color: lineColor, linewidth: 2 }))
      scene.add(line1)

      const lineGeometry2 = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(z, 0, x1),
        new THREE.Vector3(z, 0, x2),
      ])
      const line2 = new THREE.Line(lineGeometry2, new THREE.LineBasicMaterial({ color: lineColor, linewidth: 2 }))
      scene.add(line2)
    }

    const starPositions = [3, 7, 11]
    const markerGeometry = new THREE.CircleGeometry(0.15, 32)
    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 })
    for (const x of starPositions) {
      for (const z of starPositions) {
        const marker = new THREE.Mesh(markerGeometry, markerMaterial)
        marker.position.set(
          x * CELL_SIZE - (BOARD_SIZE - 1) * CELL_SIZE * 0.5,
          0.01,
          z * CELL_SIZE - (BOARD_SIZE - 1) * CELL_SIZE * 0.5,
        )
        marker.rotation.x = -Math.PI / 2
        scene.add(marker)
      }
    }
  }

  function createStone(): THREE.Mesh {
    const geometry = new THREE.CylinderGeometry(STONE_RADIUS, STONE_RADIUS, 0.15, 32)
    const material = new THREE.MeshStandardMaterial({
      color: 0x000000,
      metalness: 0.3,
      roughness: 0.4,
    })
    const stone = new THREE.Mesh(geometry, material)
    stone.castShadow = true
    stone.receiveShadow = true
    return stone
  }

  function updateStoneDisplay(x: number, z: number) {
    const stone = stonesRef.current[x][z]
    const color = gameStateRef.current[x][z] === 1 ? 0x1a1a1a : 0xf5f5f5
    const material = stone.material as THREE.MeshStandardMaterial
    material.color.setHex(color)
    stone.visible = true
  }

  function checkVictory(row: number, col: number, color: number): boolean {
    const directions = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ]

    for (const [dx, dz] of directions) {
      let count = 1

      for (let i = 1; i < 5; i++) {
        const nx = row + dx * i
        const nz = col + dz * i
        if (nx < 0 || nx >= BOARD_SIZE || nz < 0 || nz >= BOARD_SIZE || gameStateRef.current[nx][nz] !== color) {
          break
        }
        count++
      }

      for (let i = 1; i < 5; i++) {
        const nx = row - dx * i
        const nz = col - dz * i
        if (nx < 0 || nx >= BOARD_SIZE || nz < 0 || nz >= BOARD_SIZE || gameStateRef.current[nx][nz] !== color) {
          break
        }
        count++
      }

      if (count >= 5) {
        triggerBoardShake()
        setTimeout(() => {
          if (boardGroupRef.current) {
            boardGroupRef.current.position.set(0, 0, 0)
          }
          victorySequenceRef.current.meteorLaunched = true
          triggerMeteorStrike()
        }, 800)
        return true
      }
    }

    return false
  }

  function triggerBoardShake() {
    shakeRef.current = { active: true, intensity: 0.3, duration: 60 }
  }

  function updateBoardShake() {
    if (!shakeRef.current.active || !boardGroupRef.current) return

    shakeRef.current.duration--

    if (shakeRef.current.duration > 0) {
      const shake = shakeRef.current.intensity
      boardGroupRef.current.position.x = (Math.random() - 0.5) * shake
      boardGroupRef.current.position.y = (Math.random() - 0.5) * shake
      boardGroupRef.current.position.z = (Math.random() - 0.5) * shake
    } else {
      boardGroupRef.current.position.set(0, 0, 0)
      shakeRef.current.active = false
    }
  }

  function showMessage(msg: string) {
    const messageEl = document.getElementById("message")
    if (messageEl) {
      messageEl.textContent = msg
    }
  }

  const handleReset = () => {
    stonesRef.current.forEach((row) => {
      row.forEach((stone) => {
        stone.visible = false
        stone.userData.flying = false
      })
    })

    gameStateRef.current = []
    for (let i = 0; i < BOARD_SIZE; i++) {
      gameStateRef.current[i] = []
      for (let j = 0; j < BOARD_SIZE; j++) {
        gameStateRef.current[i][j] = 0
      }
    }

    playerRef.current = 1
    gameOverRef.current = false
    setVictoryData({ winner: "", show: false })
    showMessage("游戏已重置，黑色先手")
  }

  return (
    <div style={{ width: "100%", height: "100vh", position: "relative" }}>
      <div
        ref={containerRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: "20px",
          left: "50%",
          transform: "translateX(-50%)",
          backgroundColor: "rgba(0, 0, 0, 0.7)",
          color: "#fff",
          padding: "20px 30px",
          borderRadius: "8px",
          textAlign: "center",
          fontFamily: "Arial, sans-serif",
          fontSize: "18px",
        }}
      >
        <div id="message">游戏开始，黑色先手</div>
      </div>
      <button
        onClick={handleReset}
        style={{
          position: "absolute",
          bottom: "20px",
          right: "20px",
          padding: "12px 30px",
          backgroundColor: "#4CAF50",
          color: "white",
          border: "none",
          borderRadius: "5px",
          cursor: "pointer",
          fontSize: "16px",
          fontFamily: "Arial, sans-serif",
          fontWeight: "bold",
          boxShadow: "0 4px 6px rgba(0, 0, 0, 0.3)",
        }}
      >
        重新开始
      </button>
      <div
        style={{
          position: "absolute",
          bottom: "20px",
          left: "20px",
          backgroundColor: "rgba(0, 0, 0, 0.7)",
          color: "#fff",
          padding: "15px 20px",
          borderRadius: "8px",
          fontFamily: "Arial, sans-serif",
          fontSize: "14px",
          lineHeight: "1.6",
        }}
      >
        <div style={{ marginBottom: "8px" }}>
          <strong>操作说明:</strong>
        </div>
        <div>拖动: 旋转棋盘</div>
        <div>滚轮: 放大/缩小</div>
        <div>点击: 落子</div>
      </div>

      {victoryData.show && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              backgroundColor: "#1a1a2e",
              border: "3px solid #ff6600",
              borderRadius: "15px",
              padding: "40px",
              textAlign: "center",
              color: "#fff",
              fontFamily: "Arial, sans-serif",
              minWidth: "300px",
              boxShadow: "0 0 30px rgba(255, 102, 0, 0.5)",
            }}
          >
            <h1 style={{ fontSize: "32px", marginBottom: "20px", color: "#ffaa00" }}>恭喜获胜</h1>
            <p style={{ fontSize: "24px", marginBottom: "30px" }}>{victoryData.winner}方获胜</p>
            <button
              onClick={handleReset}
              style={{
                padding: "12px 30px",
                backgroundColor: "#ff6600",
                color: "white",
                border: "none",
                borderRadius: "5px",
                cursor: "pointer",
                fontSize: "16px",
                fontWeight: "bold",
                transition: "all 0.3s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#ff7722"
                e.currentTarget.style.transform = "scale(1.05)"
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "#ff6600"
                e.currentTarget.style.transform = "scale(1)"
              }}
            >
              再来一局
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
