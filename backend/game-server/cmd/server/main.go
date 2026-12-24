package main

import (
	"context"
	"log"

	"github.com/RPO-9-3/nodeWars/backend/game-server/internal/storage"
)

func main() {
	client, err := storage.OpenRedis(context.Background())
	if err != nil {
		log.Fatalf("Redis connection failed: %v", err)
	}
	defer client.Close()
	log.Println("Redis connection OK")
}
