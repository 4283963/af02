# 早高峰电梯分流系统

基于 Go (Gin 框架) 和 React 构建的智能电梯调度系统，通过 WebSocket 实时推送调度结果到闸机屏幕。

## 系统架构

```
员工刷卡 → 闸机 → /api/v1/elevator/dispatch → 后端调度算法 → WebSocket → 闸机屏幕显示
```

## 功能特性

- 🛗 **智能调度算法**: 基于电梯当前楼层和负载状态，综合评分分配最优电梯
- 🔌 **实时推送**: WebSocket 实时将分配结果推送到前端屏幕
- 📊 **状态监控**: 实时显示各电梯的当前楼层、负载情况
- 🎫 **模拟刷卡**: 前端提供模拟刷卡功能测试系统
- 📋 **调度记录**: 记录所有调度历史

## 项目结构

```
.
├── backend/                 # Go 后端
│   ├── cmd/
│   │   └── server/
│   │       └── main.go      # 主入口
│   ├── pkg/
│   │   ├── elevator/        # 电梯调度模块
│   │   │   └── manager.go
│   │   └── websocket/       # WebSocket 模块
│   │       └── hub.go
│   └── go.mod
├── frontend/                # React 前端
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── README.md
```

## 快速开始

### 1. 启动后端服务

```bash
cd backend
go mod download
go run cmd/server/main.go
```

后端服务将在 `http://localhost:8080` 启动

### 2. 启动前端服务

```bash
cd frontend
npm install
npm run dev
```

前端服务将在 `http://localhost:3000` 启动

## API 接口

### 电梯调度接口

- **URL**: `POST /api/v1/elevator/dispatch`
- **请求体**:
```json
{
  "employeeId": "E001",
  "cardId": "C1001",
  "targetFloor": 15
}
```
- **响应**:
```json
{
  "success": true,
  "elevatorId": "A",
  "message": "请前往 A 号电梯"
}
```

### 电梯状态查询

- **URL**: `GET /api/v1/elevator/status`
- **响应**:
```json
{
  "success": true,
  "elevators": {
    "A": {
      "ID": "A",
      "CurrentFloor": 1,
      "Load": 0,
      "MaxLoad": 13,
      "IsMoving": false
    },
    ...
  }
}
```

## WebSocket 连接

- **端点**: `ws://localhost:8080/ws`
- **消息格式**:
```json
{
  "type": "dispatch",
  "employeeId": "E001",
  "elevatorId": "A",
  "message": "请前往 A 号电梯",
  "cardId": "C1001"
}
```

## 调度算法说明

系统采用综合评分算法选择最优电梯：

1. **负载因子 (60%)**: 优先选择负载较轻的电梯
2. **距离因子 (40%)**: 优先选择距离目标楼层较近的电梯

计算公式:
```
score = loadFactor * 0.6 + distanceFactor * 0.4
```

其中:
- `loadFactor = (maxLoad - currentLoad) / maxLoad`
- `distanceFactor = 1 / (|currentFloor - targetFloor| + 1)`

## 技术栈

### 后端
- Go 1.21
- Gin Web Framework
- Gorilla WebSocket

### 前端
- React 18
- Vite
- CSS3 (响应式设计)
