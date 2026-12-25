package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

type NotificationHandler struct {
	notifSvc *service.NotificationService
}

func NewNotificationHandler(notifSvc *service.NotificationService) *NotificationHandler {
	return &NotificationHandler{notifSvc: notifSvc}
}

func (h *NotificationHandler) List(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	q := r.URL.Query()
	page := 1
	if raw := strings.TrimSpace(q.Get("page")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			page = n
		}
	}
	limit := 20
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 100 {
			limit = n
		}
	}
	res, err := h.notifSvc.List(r.Context(), id.UserID, page, limit)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar notifikasi berhasil dimuat.", res)
}

func (h *NotificationHandler) MarkRead(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	notifID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID notifikasi tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID notifikasi tidak valid."))
		return
	}
	if err := h.notifSvc.MarkRead(r.Context(), id.UserID, notifID); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Notifikasi ditandai sudah dibaca.", nil)
}

func (h *NotificationHandler) MarkAllRead(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	if err := h.notifSvc.MarkAllRead(r.Context(), id.UserID); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Semua notifikasi ditandai sudah dibaca.", nil)
}
