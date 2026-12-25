package handler

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"kofu-backend/internal/integration/payment"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

type OrderHandler struct {
	orderSvc *service.OrderService
}

func NewOrderHandler(orderSvc *service.OrderService) *OrderHandler {
	return &OrderHandler{orderSvc: orderSvc}
}

func (h *OrderHandler) CreateOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if idemKey == "" {
		httpresp.Unprocessable(w, "Header Idempotency-Key wajib diisi.", httpresp.FieldErr("Idempotency-Key", "VALIDATION_ERROR", "Header Idempotency-Key wajib diisi."))
		return
	}

	var body struct {
		AddressID      string  `json:"address_id"`
		CourierCode    string  `json:"courier_code"`
		CourierService string  `json:"courier_service"`
		VoucherCode    *string `json:"voucher_code"`
		PaymentMethod  string  `json:"payment_method"`
		Notes          *string `json:"notes"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	addrID, err := uuid.Parse(body.AddressID)
	if err != nil {
		httpresp.Unprocessable(w, "ID alamat tidak valid.", httpresp.FieldErr("address_id", "INVALID_UUID", "ID alamat tidak valid."))
		return
	}
	voucher := ""
	if body.VoucherCode != nil {
		voucher = *body.VoucherCode
	}
	notes := ""
	if body.Notes != nil {
		notes = *body.Notes
	}

	dto, status, err := h.orderSvc.CreateOrder(r.Context(), id.UserID, id.Role, service.CreateOrderInput{
		AddressID:      addrID,
		CourierCode:    body.CourierCode,
		CourierService: body.CourierService,
		VoucherCode:    voucher,
		PaymentMethod:  body.PaymentMethod,
		Notes:          notes,
		IdempotencyKey: idemKey,
	})
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	if status == 0 {
		status = http.StatusCreated
	}
	httpresp.JSON(w, status, "Pesanan berhasil dibuat. Silakan selesaikan pembayaran.", dto)
}

func (h *OrderHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	q := r.URL.Query()
	page := 1
	if raw := strings.TrimSpace(q.Get("page")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 {
			httpresp.Unprocessable(w, "Parameter page tidak valid.", httpresp.FieldErr("page", "VALIDATION_ERROR", "Page minimal 1."))
			return
		}
		page = n
	}
	limit := 10
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 100 {
			httpresp.Unprocessable(w, "Parameter limit tidak valid.", httpresp.FieldErr("limit", "VALIDATION_ERROR", "Limit harus antara 1 dan 100."))
			return
		}
		limit = n
	}

	res, err := h.orderSvc.ListOrders(r.Context(), id.UserID, q.Get("group"), page, limit)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Riwayat pesanan berhasil dimuat.", res)
}

func (h *OrderHandler) GetOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID pesanan tidak valid."))
		return
	}
	dto, err := h.orderSvc.GetOrderDetail(r.Context(), id.UserID, orderID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Detail pesanan berhasil dimuat.", dto)
}

func (h *OrderHandler) SyncPayment(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID pesanan tidak valid."))
		return
	}
	var body struct {
		MockAction string `json:"mock_action"`
	}
	if r.Body != nil {
		raw, _ := io.ReadAll(io.LimitReader(r.Body, 4096))
		if len(strings.TrimSpace(string(raw))) > 0 {
			if err := json.Unmarshal(raw, &body); err != nil {
				httpresp.BadRequest(w, "Format data JSON tidak valid.", httpresp.CodeErr("INVALID_JSON", err.Error()))
				return
			}
		}
	}
	dto, err := h.orderSvc.SyncPayment(r.Context(), id.UserID, orderID, body.MockAction)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Status pembayaran berhasil diperbarui.", dto)
}

func (h *OrderHandler) CancelOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID pesanan tidak valid."))
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if r.Body != nil {
		raw, _ := io.ReadAll(io.LimitReader(r.Body, 4096))
		if len(strings.TrimSpace(string(raw))) > 0 {
			_ = json.Unmarshal(raw, &body)
		}
	}
	dto, err := h.orderSvc.CancelOrder(r.Context(), id.UserID, orderID, body.Reason)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pesanan berhasil dibatalkan dan stok telah dikembalikan.", dto)
}

func (h *OrderHandler) Reorder(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID pesanan tidak valid."))
		return
	}
	res, err := h.orderSvc.Reorder(r.Context(), id.UserID, id.Role, orderID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Item tersedia berhasil disalin ke keranjang.", res)
}

func (h *OrderHandler) CompleteOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID pesanan tidak valid."))
		return
	}
	res, err := h.orderSvc.CompleteOrder(r.Context(), id.UserID, orderID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pesanan selesai. EXP belanja telah ditambahkan.", res)
}

func (h *OrderHandler) MidtransWebhook(w http.ResponseWriter, r *http.Request) {
	rawBody, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		httpresp.BadRequest(w, "Gagal membaca payload webhook.")
		return
	}
	var payload payment.WebhookPayload
	if err := json.Unmarshal(rawBody, &payload); err != nil {
		httpresp.BadRequest(w, "Format payload webhook tidak valid.", httpresp.CodeErr("INVALID_JSON", err.Error()))
		return
	}
	if err := h.orderSvc.HandleMidtransWebhook(r.Context(), payload, rawBody); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Webhook diproses.", nil)
}
