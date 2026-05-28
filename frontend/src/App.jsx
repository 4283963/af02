import { useState, useEffect, useRef, useCallback } from 'react'

const WS_URL = 'ws://localhost:8080/ws'
const HEARTBEAT_INTERVAL = 25000
const RECONNECT_DELAY = 3000
const MAX_RECONNECT_DELAY = 30000

const CARD_TYPES = [
  { value: 'employee', label: '员工卡', icon: '👤' },
  { value: 'visitor', label: '访客（带大行李）', icon: '🧳' },
  { value: 'special', label: '特殊报备人员', icon: '⭐' }
]

function App() {
  const [isConnected, setIsConnected] = useState(false)
  const [currentElevator, setCurrentElevator] = useState(null)
  const [elevators, setElevators] = useState({})
  const [dispatchLogs, setDispatchLogs] = useState([])
  const [formData, setFormData] = useState({
    employeeId: '',
    cardId: '',
    targetFloor: 15,
    cardType: 'employee'
  })
  const [lastHeartbeat, setLastHeartbeat] = useState(null)
  const [reconnectCount, setReconnectCount] = useState(0)

  const wsRef = useRef(null)
  const heartbeatTimerRef = useRef(null)
  const reconnectTimerRef = useRef(null)
  const reconnectDelayRef = useRef(RECONNECT_DELAY)
  const isManualCloseRef = useRef(false)

  const clearTimers = useCallback(() => {
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current)
      heartbeatTimerRef.current = null
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
  }, [])

  const startHeartbeat = useCallback(() => {
    heartbeatTimerRef.current = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'ping' }))
        } catch (error) {
          console.error('发送心跳失败:', error)
        }
      }
    }, HEARTBEAT_INTERVAL)
  }, [])

  const connectWebSocket = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return
    }

    isManualCloseRef.current = false
    const ws = new WebSocket(WS_URL)

    ws.onopen = () => {
      console.log('WebSocket 连接成功')
      setIsConnected(true)
      setReconnectCount(0)
      reconnectDelayRef.current = RECONNECT_DELAY
      startHeartbeat()
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        
        if (data.type === 'heartbeat') {
          setLastHeartbeat(new Date(data.timestamp))
          return
        }

        if (data.type === 'dispatch') {
          handleDispatchMessage(data)
        }
      } catch (error) {
        console.error('解析消息失败:', error)
      }
    }

    ws.onclose = (event) => {
      console.log(`WebSocket 连接断开，代码: ${event.code}, 原因: ${event.reason}`)
      setIsConnected(false)
      clearTimers()

      if (!isManualCloseRef.current) {
        console.log(`尝试重连 (${reconnectDelayRef.current / 1000}秒后)...`)
        setReconnectCount(prev => prev + 1)
        
        reconnectTimerRef.current = setTimeout(() => {
          reconnectDelayRef.current = Math.min(reconnectDelayRef.current * 2, MAX_RECONNECT_DELAY)
          connectWebSocket()
        }, reconnectDelayRef.current)
      }
    }

    ws.onerror = (error) => {
      console.error('WebSocket 错误:', error)
    }

    wsRef.current = ws
  }, [clearTimers, startHeartbeat])

  const disconnectWebSocket = useCallback(() => {
    isManualCloseRef.current = true
    clearTimers()
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    setIsConnected(false)
  }, [clearTimers])

  useEffect(() => {
    connectWebSocket()
    fetchElevatorStatus()

    return () => {
      disconnectWebSocket()
    }
  }, [connectWebSocket, disconnectWebSocket])

  const fetchElevatorStatus = async () => {
    try {
      const response = await fetch('http://localhost:8080/api/v1/elevator/status')
      const data = await response.json()
      if (data.success) {
        setElevators(data.elevators)
      }
    } catch (error) {
      console.error('获取电梯状态失败:', error)
    }
  }

  const handleDispatchMessage = (data) => {
    setCurrentElevator(data)
    
    const newLog = {
      id: Date.now(),
      time: new Date().toLocaleTimeString('zh-CN'),
      employeeId: data.employeeId,
      elevatorId: data.elevatorId,
      message: data.message,
      cardId: data.cardId,
      timestamp: data.timestamp,
      isSpecial: data.isSpecial,
      doorWaitTime: data.doorWaitTime,
      cardType: data.cardType
    }
    
    setDispatchLogs(prev => [newLog, ...prev].slice(0, 20))

    setTimeout(() => {
      fetchElevatorStatus()
    }, 100)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    
    try {
      const response = await fetch('http://localhost:8080/api/v1/elevator/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(formData)
      })
      
      const data = await response.json()
      if (data.success) {
        setFormData(prev => ({ ...prev, employeeId: '', cardId: '' }))
      }
    } catch (error) {
      console.error('调度请求失败:', error)
    }
  }

  const handleInputChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const getLoadBarClass = (load, maxLoad) => {
    const ratio = load / maxLoad
    if (ratio >= 0.9) return 'full'
    if (ratio >= 0.7) return 'high'
    return ''
  }

  const getDoorWaitTimeClass = (doorWaitTime) => {
    if (doorWaitTime && doorWaitTime > 5) return 'elevator-extended'
    return ''
  }

  const getCardTypeLabel = (cardType) => {
    const type = CARD_TYPES.find(t => t.value === cardType)
    return type ? `${type.icon} ${type.label}` : cardType
  }

  const handleManualReconnect = () => {
    disconnectWebSocket()
    setTimeout(() => {
      reconnectDelayRef.current = RECONNECT_DELAY
      connectWebSocket()
    }, 100)
  }

  return (
    <div className="app">
      <header className="header">
        <h1>🏢 早高峰电梯分流系统</h1>
        <div className="status-info">
          <p className="status">
            WebSocket 状态: 
            <span className={isConnected ? 'status-connected' : 'status-disconnected'}>
              {isConnected ? ' 已连接' : ' 未连接'}
            </span>
          </p>
          {lastHeartbeat && (
            <p className="status">
              最后心跳: {lastHeartbeat.toLocaleTimeString('zh-CN')}
            </p>
          )}
          {reconnectCount > 0 && (
            <p className="status">
              重连次数: {reconnectCount}
            </p>
          )}
          {!isConnected && (
            <button className="btn-reconnect" onClick={handleManualReconnect}>
              手动重连
            </button>
          )}
        </div>
      </header>

      <div className="container">
        <div className="card">
          <h2>📺 闸机屏幕显示</h2>
          <div className="elevator-display">
            <div className={`elevator-indicator ${!currentElevator ? 'elevator-idle' : ''} ${getDoorWaitTimeClass(currentElevator?.doorWaitTime)}`}>
              <span className="elevator-label">请乘坐</span>
              <span className="elevator-id">{currentElevator ? currentElevator.elevatorId : '-'}</span>
              <span className="elevator-label">号电梯</span>
            </div>
            <p className="elevator-message">
              {currentElevator ? currentElevator.message : '等待刷卡...'}
            </p>
            {currentElevator?.isSpecial && (
              <div className="special-notice">
                ⚠️ 特殊人员模式 · 开门时间 {currentElevator.doorWaitTime} 秒
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <h2>🛗 电梯实时状态</h2>
          <div className="elevators-grid">
            {Object.values(elevators).map(elevator => {
              const isExtended = elevator.DoorWaitTime && elevator.DoorWaitTime > 5000000000
              return (
                <div 
                  key={elevator.ID} 
                  className={`elevator-card ${currentElevator?.elevatorId === elevator.ID ? 'active' : ''} ${isExtended ? 'elevator-card-extended' : ''}`}
                >
                  <div className="elevator-card-header">
                    {elevator.ID} 号电梯
                    {isExtended && <span className="extended-badge">⏱️ 12秒</span>}
                  </div>
                  <div className="elevator-card-floor">{elevator.CurrentFloor}F</div>
                  <div className="elevator-card-load">
                    负载: {elevator.Load}/{elevator.MaxLoad} 人
                  </div>
                  <div className="load-bar">
                    <div 
                      className={`load-bar-fill ${getLoadBarClass(elevator.Load, elevator.MaxLoad)}`}
                      style={{ width: `${(elevator.Load / elevator.MaxLoad) * 100}%` }}
                    ></div>
                  </div>
                  {isExtended && (
                    <div className="door-wait-info">
                      开门等候: 12秒 (已延长)
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="card">
          <h2>🎫 模拟闸机刷卡</h2>
          <form className="dispatch-form" onSubmit={handleSubmit}>
            <div className="form-group">
              <label>工牌类型</label>
              <div className="card-type-options">
                {CARD_TYPES.map(type => (
                  <label 
                    key={type.value}
                    className={`card-type-option ${formData.cardType === type.value ? 'selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="cardType"
                      value={type.value}
                      checked={formData.cardType === type.value}
                      onChange={handleInputChange}
                    />
                    <span>{type.icon} {type.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="form-group">
              <label>员工编号</label>
              <input
                type="text"
                name="employeeId"
                value={formData.employeeId}
                onChange={handleInputChange}
                placeholder="请输入员工编号"
                required
              />
            </div>
            <div className="form-group">
              <label>卡号</label>
              <input
                type="text"
                name="cardId"
                value={formData.cardId}
                onChange={handleInputChange}
                placeholder="请输入卡号"
                required
              />
            </div>
            <div className="form-group">
              <label>目标楼层</label>
              <input
                type="number"
                name="targetFloor"
                value={formData.targetFloor}
                onChange={handleInputChange}
                min="1"
                max="30"
                required
              />
            </div>
            {formData.cardType !== 'employee' && (
              <div className="form-notice">
                ⚠️ {formData.cardType === 'visitor' ? '访客（大行李）' : '特殊报备人员'}：开门等候时间将自动延长至 12 秒
              </div>
            )}
            <button type="submit" className="btn-dispatch">
              刷卡进入
            </button>
          </form>
        </div>

        <div className="card">
          <h2>📋 调度记录</h2>
          <div className="dispatch-log">
            {dispatchLogs.length === 0 ? (
              <p style={{ color: '#94a3b8', textAlign: 'center', padding: '20px' }}>
                暂无调度记录
              </p>
            ) : (
              dispatchLogs.map(log => (
                <div 
                  key={log.id} 
                  className={`log-item elevator-${log.elevatorId.toLowerCase()} ${log.isSpecial ? 'log-special' : ''}`}
                >
                  <div className="log-time">{log.time} {log.isSpecial && <span className="special-tag">⭐ 特殊</span>}</div>
                  <div className="log-content">
                    员工 {log.employeeId} ({getCardTypeLabel(log.cardType)}) → {log.elevatorId} 号电梯
                    {log.isSpecial && <span className="door-time"> · ⏱️{log.doorWaitTime}s</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
