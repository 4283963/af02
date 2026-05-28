package elevator

import (
	"sync"
	"time"
)

const (
	CardTypeEmployee    = "employee"
	CardTypeVisitor     = "visitor"
	CardTypeSpecial     = "special"

	StandardDoorWaitTime = 5 * time.Second
	ExtendedDoorWaitTime = 12 * time.Second
)

type Elevator struct {
	ID           string
	CurrentFloor int
	Load         int
	MaxLoad      int
	IsMoving     bool
	LastUsed     time.Time
	DoorWaitTime time.Duration
}

type DispatchRequest struct {
	EmployeeID  string
	TargetFloor int
	CardID      string
	CardType    string
}

type DispatchResponse struct {
	ElevatorID   string
	Message      string
	IsSpecial    bool
	DoorWaitTime time.Duration
	CardType     string
}

type DispatchRecord struct {
	EmployeeID   string
	CardID       string
	TargetFloor  int
	ElevatorID   string
	Timestamp    time.Time
	CardType     string
	IsSpecial    bool
	DoorWaitTime time.Duration
}

type Manager struct {
	elevators     map[string]*Elevator
	dispatchQueue []DispatchRecord
	queueMu       sync.Mutex
	mu            sync.RWMutex
}

func NewManager() *Manager {
	return &Manager{
		elevators: map[string]*Elevator{
			"A": {ID: "A", CurrentFloor: 1, Load: 0, MaxLoad: 13, IsMoving: false, LastUsed: time.Now(), DoorWaitTime: StandardDoorWaitTime},
			"B": {ID: "B", CurrentFloor: 1, Load: 0, MaxLoad: 13, IsMoving: false, LastUsed: time.Now(), DoorWaitTime: StandardDoorWaitTime},
			"C": {ID: "C", CurrentFloor: 5, Load: 2, MaxLoad: 13, IsMoving: false, LastUsed: time.Now(), DoorWaitTime: StandardDoorWaitTime},
			"D": {ID: "D", CurrentFloor: 10, Load: 5, MaxLoad: 13, IsMoving: false, LastUsed: time.Now(), DoorWaitTime: StandardDoorWaitTime},
		},
		dispatchQueue: make([]DispatchRecord, 0, 100),
	}
}

func (m *Manager) Dispatch(req DispatchRequest) DispatchResponse {
	m.mu.Lock()
	defer m.mu.Unlock()

	isSpecial := req.CardType == CardTypeVisitor || req.CardType == CardTypeSpecial
	doorWaitTime := StandardDoorWaitTime

	if isSpecial {
		doorWaitTime = ExtendedDoorWaitTime
	}

	bestElevator := m.selectBestElevator(req.TargetFloor)
	bestElevator.Load++
	bestElevator.LastUsed = time.Now()

	if isSpecial {
		bestElevator.DoorWaitTime = ExtendedDoorWaitTime
	}

	var message string
	if isSpecial {
		cardTypeLabel := "访客"
		if req.CardType == CardTypeSpecial {
			cardTypeLabel = "特殊报备"
		}
		message = cardTypeLabel + "请前往 " + bestElevator.ID + " 号电梯，开门时间已延长"
	} else {
		message = "请前往 " + bestElevator.ID + " 号电梯"
	}

	record := DispatchRecord{
		EmployeeID:   req.EmployeeID,
		CardID:       req.CardID,
		TargetFloor:  req.TargetFloor,
		ElevatorID:   bestElevator.ID,
		Timestamp:    time.Now(),
		CardType:     req.CardType,
		IsSpecial:    isSpecial,
		DoorWaitTime: doorWaitTime,
	}

	m.queueMu.Lock()
	m.dispatchQueue = append(m.dispatchQueue, record)
	if len(m.dispatchQueue) > 1000 {
		m.dispatchQueue = m.dispatchQueue[len(m.dispatchQueue)-500:]
	}
	m.queueMu.Unlock()

	return DispatchResponse{
		ElevatorID:   bestElevator.ID,
		Message:      message,
		IsSpecial:    isSpecial,
		DoorWaitTime: doorWaitTime,
		CardType:     req.CardType,
	}
}

func (m *Manager) selectBestElevator(targetFloor int) *Elevator {
	var best *Elevator
	bestScore := -1.0

	for _, elev := range m.elevators {
		if elev.Load >= elev.MaxLoad {
			continue
		}

		score := m.calculateScore(elev, targetFloor)
		if score > bestScore {
			bestScore = score
			best = elev
		}
	}

	if best == nil {
		for _, elev := range m.elevators {
			return elev
		}
	}

	return best
}

func (m *Manager) calculateScore(e *Elevator, targetFloor int) float64 {
	distance := abs(e.CurrentFloor - targetFloor)
	loadFactor := float64(e.MaxLoad-e.Load) / float64(e.MaxLoad)
	distanceFactor := 1.0 / (float64(distance) + 1.0)
	return loadFactor*0.6 + distanceFactor*0.4
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}

func (m *Manager) GetElevators() map[string]*Elevator {
	m.mu.RLock()
	defer m.mu.RUnlock()

	result := make(map[string]*Elevator)
	for k, v := range m.elevators {
		result[k] = &Elevator{
			ID:           v.ID,
			CurrentFloor: v.CurrentFloor,
			Load:         v.Load,
			MaxLoad:      v.MaxLoad,
			IsMoving:     v.IsMoving,
			LastUsed:     v.LastUsed,
			DoorWaitTime: v.DoorWaitTime,
		}
	}
	return result
}

func (m *Manager) GetDispatchHistory(count int) []DispatchRecord {
	m.queueMu.Lock()
	defer m.queueMu.Unlock()

	if count <= 0 || count > len(m.dispatchQueue) {
		count = len(m.dispatchQueue)
	}

	result := make([]DispatchRecord, count)
	copy(result, m.dispatchQueue[len(m.dispatchQueue)-count:])
	return result
}

func (m *Manager) ResetDoorWaitTime(id string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if e, exists := m.elevators[id]; exists {
		e.DoorWaitTime = StandardDoorWaitTime
	}
}

func (m *Manager) UpdateElevator(id string, floor, load int, isMoving bool) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if e, exists := m.elevators[id]; exists {
		e.CurrentFloor = floor
		e.Load = load
		e.IsMoving = isMoving
	}
}
