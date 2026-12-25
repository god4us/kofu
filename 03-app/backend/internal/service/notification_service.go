package service

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/repository/sqlc"
)

type NotificationDTO struct {
	ID          uuid.UUID  `json:"id"`
	Type        string     `json:"type"`
	Title       string     `json:"title"`
	Body        string     `json:"body"`
	Href        string     `json:"href"`
	ReferenceID *uuid.UUID `json:"reference_id"`
	IsRead      bool       `json:"is_read"`
	CreatedAt   time.Time  `json:"created_at"`
}

type NotificationListDTO struct {
	Items       []NotificationDTO `json:"items"`
	UnreadCount int64             `json:"unread_count"`
	Page        int               `json:"page"`
	Limit       int               `json:"limit"`
}

type NotificationService struct {
	pool    *pgxpool.Pool
	queries *sqlc.Queries
}

func NewNotificationService(pool *pgxpool.Pool) *NotificationService {
	return &NotificationService{
		pool:    pool,
		queries: sqlc.New(pool),
	}
}

func (s *NotificationService) List(ctx context.Context, userID uuid.UUID, page, limit int) (*NotificationListDTO, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	offset := (page - 1) * limit

	unread, err := s.queries.CountUnreadNotificationsByUser(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("count unread notifications: %w", err)
	}
	rows, err := s.queries.ListNotificationsByUser(ctx, sqlc.ListNotificationsByUserParams{
		UserID: userID,
		Limit:  int32(limit),
		Offset: int32(offset),
	})
	if err != nil {
		return nil, fmt.Errorf("list notifications: %w", err)
	}

	items := make([]NotificationDTO, 0, len(rows))
	for _, r := range rows {
		items = append(items, NotificationDTO{
			ID:          r.ID,
			Type:        r.Type,
			Title:       r.Title,
			Body:        r.Body,
			Href:        r.Href,
			ReferenceID: r.ReferenceID,
			IsRead:      r.IsRead,
			CreatedAt:   r.CreatedAt.UTC(),
		})
	}
	return &NotificationListDTO{
		Items:       items,
		UnreadCount: unread,
		Page:        page,
		Limit:       limit,
	}, nil
}

func (s *NotificationService) MarkRead(ctx context.Context, userID, notifID uuid.UUID) error {
	affected, err := s.queries.MarkNotificationRead(ctx, sqlc.MarkNotificationReadParams{
		ID:     notifID,
		UserID: userID,
	})
	if err != nil {
		return fmt.Errorf("mark notification read: %w", err)
	}
	if affected == 0 {
		return NewAppError(404, "", "NOTIFICATION_NOT_FOUND", "Notifikasi tidak ditemukan.")
	}
	return nil
}

func (s *NotificationService) MarkAllRead(ctx context.Context, userID uuid.UUID) error {
	if err := s.queries.MarkAllNotificationsRead(ctx, userID); err != nil {
		return fmt.Errorf("mark all notifications read: %w", err)
	}
	return nil
}
