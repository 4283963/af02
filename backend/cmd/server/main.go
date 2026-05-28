package main

import (
	"log"
	"net/http"
	"strconv"
	"time"

	"elevator-dispatch/pkg/elevator"
	"elevator-dispatch/pkg/websocket"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	gorillaWs "github.com/gorilla/websocket"
)

var (
	elevatorManager *elevator.Manager
	wsHub           *websocket.Hub
	upgrader        = gorillaWs.Upgrader{
		ReadBufferSize:  1024,
		WriteBufferSize: 1024,
		CheckOrigin: func(r *http.Request) bool {
			return true
		},
	}
)

type DispatchRequest struct {
	EmployeeID  string `json:"employeeId" binding:"required"`
	CardID      string `json:"cardId" binding:"required"`
	TargetFloor int    `json:"targetFloor" binding:"required,min=1,max=30"`
	CardType    string `json:"cardType" binding:"required,oneof=employee visitor special"`
}

type DispatchResponse struct {
	Success      bool    `json:"success"`
	ElevatorID   string  `json:"elevatorId"`
	Message      string  `json:"message"`
	IsSpecial    bool    `json:"isSpecial"`
	DoorWaitTime float64 `json:"doorWaitTime"`
	CardType     string  `json:"cardType"`
}

func main() {
	elevatorManager = elevator.NewManager()
	wsHub = websocket.NewHub()

	go wsHub.Run()
	go startHeartbeatTicker()

	r := gin.Default()

	r.Use(cors.New(cors.Config{
		AllowOrigins:     []string{"*"},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"*"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
	}))

	api := r.Group("/api/v1")
	{
		api.POST("/elevator/dispatch", handleDispatch)
		api.GET("/elevator/status", handleStatus)
		api.GET("/elevator/history", handleHistory)
		api.GET("/health", handleHealth)
	}

	r.GET("/ws", handleWebSocket)

	log.Println("服务器启动在 :8080")
	log.Println("WebSocket 端点: ws://localhost:8080/ws")
	log.Println("API 端点: http://localhost:8080/api/v1/elevator/dispatch")
	r.Run(":8080")
}

func startHeartbeatTicker() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	for range ticker.C {
		wsHub.BroadcastHeartbeat()
	}
}

func handleDispatch(c *gin.Context) {
	var req DispatchRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "请求参数错误: " + err.Error()})
		return
	}

	result := elevatorManager.Dispatch(elevator.DispatchRequest{
		EmployeeID:  req.EmployeeID,
		CardID:      req.CardID,
		TargetFloor: req.TargetFloor,
		CardType:    req.CardType,
	})

	wsHub.BroadcastDispatch(websocket.DispatchMessage{
		Type:         "dispatch",
		EmployeeID:   req.EmployeeID,
		ElevatorID:   result.ElevatorID,
		Message:      result.Message,
		CardID:       req.CardID,
		IsSpecial:    result.IsSpecial,
		DoorWaitTime: result.DoorWaitTime.Seconds(),
		CardType:     result.CardType,
	})

	if result.IsSpecial {
		log.Printf("[特殊人员] 员工 %s (类型: %s, 卡号: %s) 分配到 %s 号电梯，目标楼层: %d，开门时间: %.0f秒",
			req.EmployeeID, req.CardType, req.CardID, result.ElevatorID, req.TargetFloor, result.DoorWaitTime.Seconds())
	} else {
		log.Printf("员工 %s (卡号: %s) 分配到 %s 号电梯，目标楼层: %d",
			req.EmployeeID, req.CardID, result.ElevatorID, req.TargetFloor)
	}

	c.JSON(http.StatusOK, DispatchResponse{
		Success:      true,
		ElevatorID:   result.ElevatorID,
		Message:      result.Message,
		IsSpecial:    result.IsSpecial,
		DoorWaitTime: result.DoorWaitTime.Seconds(),
		CardType:     result.CardType,
	})
}

func handleStatus(c *gin.Context) {
	status := elevatorManager.GetElevators()
	c.JSON(http.StatusOK, gin.H{"success": true, "elevators": status})
}

func handleHealth(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"success": true, "status": "healthy"})
}

func handleHistory(c *gin.Context) {
	count := 50
	if c.Query("count") != "" {
		if n, err := strconv.Atoi(c.Query("count")); err == nil && n > 0 {
			count = n
		}
	}
	history := elevatorManager.GetDispatchHistory(count)
	c.JSON(http.StatusOK, gin.H{"success": true, "history": history})
}

func handleWebSocket(c *gin.Context) {
	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("WebSocket 升级失败: %v", err)
		return
	}

	client := &websocket.Client{
		Hub:  wsHub,
		Conn: conn,
		Send: make(chan []byte, 256),
	}

	wsHub.Register(client)

	go client.WritePump()
	go client.ReadPump()
}
