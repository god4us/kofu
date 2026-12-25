package worker

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/repository/sqlc"
)

const (
	workerBatchSize           int32 = 50
	defaultVipThreshold       int64 = 2_500_000
	defaultFailedRetentionDay int64 = 30
)

type Worker struct {
	pool    *pgxpool.Pool
	queries *sqlc.Queries
	log     *slog.Logger
}

func New(pool *pgxpool.Pool, log *slog.Logger) *Worker {
	return &Worker{
		pool:    pool,
		queries: sqlc.New(pool),
		log:     log,
	}
}

func (w *Worker) Start(ctx context.Context, interval time.Duration) {
	if interval < 5*time.Second {
		interval = 60 * time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	w.log.Info("worker_started", slog.String("interval", interval.String()))
	w.runOnce(ctx)

	for {
		select {
		case <-ctx.Done():
			w.log.Info("worker_stopped")
			return
		case <-ticker.C:
			w.runOnce(ctx)
		}
	}
}

func (w *Worker) runOnce(ctx context.Context) {
	jobCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()

	if n, err := w.RunAutoExpire(jobCtx); err != nil {
		w.log.Error("worker_auto_expire_error", slog.String("error", err.Error()))
	} else if n > 0 {
		w.log.Info("worker_auto_expire_done", slog.Int("expired_count", n))
	}

	if n, err := w.RunAutoComplete(jobCtx); err != nil {
		w.log.Error("worker_auto_complete_error", slog.String("error", err.Error()))
	} else if n > 0 {
		w.log.Info("worker_auto_complete_done", slog.Int("completed_count", n))
	}

	if n, err := w.RunCleanup(jobCtx); err != nil {
		w.log.Error("worker_cleanup_error", slog.String("error", err.Error()))
	} else if n > 0 {
		w.log.Info("worker_cleanup_done", slog.Int64("cleaned_rows", n))
	}
}

func (w *Worker) readSettingInt64(ctx context.Context, q *sqlc.Queries, key string, fallback int64) int64 {
	s, err := q.GetAppSetting(ctx, key)
	if err != nil {
		return fallback
	}
	var num int64
	if json.Unmarshal(s.ValueJson, &num) == nil && num > 0 {
		return num
	}
	var str string
	if json.Unmarshal(s.ValueJson, &str) == nil {
		if parsed, err := strconv.ParseInt(strings.TrimSpace(str), 10, 64); err == nil && parsed > 0 {
			return parsed
		}
	}
	return fallback
}

func (w *Worker) RunAutoExpire(ctx context.Context) (int, error) {
	tx, err := w.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("auto expire begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := w.queries.WithTx(tx)

	expiredOrders, err := qtx.LockExpiredPendingOrders(ctx, workerBatchSize)
	if err != nil {
		return 0, fmt.Errorf("auto expire lock orders: %w", err)
	}
	if len(expiredOrders) == 0 {
		return 0, nil
	}

	for _, o := range expiredOrders {
		if err := qtx.MarkOrderExpired(ctx, o.ID); err != nil {
			return 0, fmt.Errorf("auto expire mark order %s: %w", o.OrderNumber, err)
		}
		_ = qtx.UpdatePaymentStatus(ctx, sqlc.UpdatePaymentStatusParams{OrderID: o.ID, Status: "EXPIRED"})

		items, iErr := qtx.ListOrderItemsByOrderID(ctx, o.ID)
		if iErr != nil {
			return 0, fmt.Errorf("auto expire list items %s: %w", o.OrderNumber, iErr)
		}
		if len(items) > 0 {
			qtyByVar := make(map[uuid.UUID]int32, len(items))
			varIDs := make([]uuid.UUID, 0, len(items))
			for _, it := range items {
				if _, ok := qtyByVar[it.VariantID]; !ok {
					varIDs = append(varIDs, it.VariantID)
				}
				qtyByVar[it.VariantID] += it.Qty
			}
			sort.Slice(varIDs, func(i, j int) bool { return varIDs[i].String() < varIDs[j].String() })
			if _, err := qtx.LockProductVariantsByIDs(ctx, varIDs); err != nil {
				return 0, fmt.Errorf("auto expire lock variants: %w", err)
			}
			for _, vid := range varIDs {
				if err := qtx.IncrementVariantStock(ctx, sqlc.IncrementVariantStockParams{ID: vid, StockQty: qtyByVar[vid]}); err != nil {
					return 0, fmt.Errorf("auto expire restore stock: %w", err)
				}
			}
		}

		refID := o.ID
		_, _ = qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
			UserID:      o.UserID,
			Type:        "ORDER_EXPIRED",
			Title:       fmt.Sprintf("Pesanan %s Kedaluwarsa", o.OrderNumber),
			Body:        "Batas waktu pembayaran telah berakhir. Anda dapat menekan Ulangi Transaksi untuk memesan kembali.",
			Href:        "/orders/" + o.ID.String(),
			ReferenceID: &refID,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("auto expire commit: %w", err)
	}
	return len(expiredOrders), nil
}

func (w *Worker) RunAutoComplete(ctx context.Context) (int, error) {
	tx, err := w.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("auto complete begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := w.queries.WithTx(tx)

	dueOrders, err := qtx.LockDueAutoCompleteOrders(ctx, workerBatchSize)
	if err != nil {
		return 0, fmt.Errorf("auto complete lock orders: %w", err)
	}
	if len(dueOrders) == 0 {
		return 0, nil
	}

	threshold := w.readSettingInt64(ctx, qtx, "vip_threshold_amount", defaultVipThreshold)

	for _, o := range dueOrders {
		if err := qtx.MarkOrderAutoCompleted(ctx, o.ID); err != nil {
			return 0, fmt.Errorf("auto complete mark order %s: %w", o.OrderNumber, err)
		}

		user, uErr := qtx.GetUserByIDForUpdate(ctx, o.UserID)
		if uErr != nil {
			return 0, fmt.Errorf("auto complete lock user %s: %w", o.UserID, uErr)
		}
		updatedUser, aErr := qtx.AddUserLifetimeSpend(ctx, sqlc.AddUserLifetimeSpendParams{
			ID: o.UserID, LifetimeSpend: o.ExpEligibleAmount,
		})
		if aErr != nil {
			return 0, fmt.Errorf("auto complete add exp %s: %w", o.UserID, aErr)
		}

		refID := o.ID
		if user.Role == "MEMBER" && updatedUser.LifetimeSpend >= threshold {
			if _, upErr := qtx.UpgradeUserRole(ctx, sqlc.UpgradeUserRoleParams{ID: o.UserID, Role: "MEMBER_VIP"}); upErr != nil {
				return 0, fmt.Errorf("auto complete upgrade vip: %w", upErr)
			}
			_, _ = qtx.CreateTierHistory(ctx, sqlc.CreateTierHistoryParams{
				UserID:      o.UserID,
				OldRole:     "MEMBER",
				NewRole:     "MEMBER_VIP",
				TriggerType: "AUTO_UPGRADE",
				OrderID:     &refID,
				ChangedBy:   nil,
				Reason:      fmt.Sprintf("Auto-upgrade otomatis setelah pesanan %s selesai (EXP Rp %d).", o.OrderNumber, updatedUser.LifetimeSpend),
			})
			_, _ = qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
				UserID:      o.UserID,
				Type:        "VIP_UPGRADED",
				Title:       "Selamat, Anda Menjadi Member VIP!",
				Body:        "Pesanan selesai dan EXP Anda mencapai target VIP. Nikmati harga khusus dan akses awal drop!",
				Href:        "/catalog?release_phase=VIP_EARLY_ACCESS",
				ReferenceID: &refID,
			})
		} else {
			_, _ = qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
				UserID:      o.UserID,
				Type:        "ORDER_COMPLETED",
				Title:       fmt.Sprintf("Pesanan %s Selesai Otomatis", o.OrderNumber),
				Body:        fmt.Sprintf("Terima kasih telah berbelanja! EXP belanja +Rp %d telah ditambahkan.", o.ExpEligibleAmount),
				Href:        "/orders/" + o.ID.String(),
				ReferenceID: &refID,
			})
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("auto complete commit: %w", err)
	}
	return len(dueOrders), nil
}

func (w *Worker) RunCleanup(ctx context.Context) (int64, error) {
	tx, err := w.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("cleanup begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := w.queries.WithTx(tx)

	retentionDays := w.readSettingInt64(ctx, qtx, "failed_order_retention_days", defaultFailedRetentionDay)
	cutoff := time.Now().UTC().Add(-time.Duration(retentionDays) * 24 * time.Hour)

	var totalCleaned int64
	orderIDs, err := qtx.LockOldFailedOrdersForCleanup(ctx, sqlc.LockOldFailedOrdersForCleanupParams{
		UpdatedAt: cutoff,
		Limit:     workerBatchSize,
	})
	if err != nil {
		return 0, fmt.Errorf("cleanup lock old orders: %w", err)
	}
	if len(orderIDs) > 0 {
		deleted, dErr := qtx.DeleteOrdersByIDs(ctx, orderIDs)
		if dErr != nil {
			return 0, fmt.Errorf("cleanup delete old orders: %w", dErr)
		}
		totalCleaned += deleted
	}

	if err := qtx.DeleteExpiredShippingRateCache(ctx); err != nil {
		return 0, fmt.Errorf("cleanup shipping cache: %w", err)
	}
	idemDeleted, err := qtx.DeleteExpiredIdempotencyKeys(ctx)
	if err != nil {
		return 0, fmt.Errorf("cleanup idempotency keys: %w", err)
	}
	totalCleaned += idemDeleted

	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("cleanup commit: %w", err)
	}
	return totalCleaned, nil
}
