package handler

import (
	"net/http"

	"github.com/google/uuid"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

type ShippingHandler struct {
	shippingSvc *service.ShippingService
}

func NewShippingHandler(shippingSvc *service.ShippingService) *ShippingHandler {
	return &ShippingHandler{shippingSvc: shippingSvc}
}

func (h *ShippingHandler) SearchDestinations(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	list, err := h.shippingSvc.SearchDestinations(r.Context(), q)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar destinasi berhasil dimuat.", list)
}

func (h *ShippingHandler) CalculateRates(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var body struct {
		AddressID string `json:"address_id"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	addrID, err := uuid.Parse(body.AddressID)
	if err != nil {
		httpresp.Unprocessable(w, "ID alamat tidak valid.", httpresp.FieldErr("address_id", "INVALID_UUID", "ID alamat tidak valid."))
		return
	}
	res, err := h.shippingSvc.GetRatesForAddress(r.Context(), id.UserID, addrID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Tarif ongkir berhasil dimuat.", res)
}

type VoucherHandler struct {
	voucherSvc *service.VoucherService
}

func NewVoucherHandler(voucherSvc *service.VoucherService) *VoucherHandler {
	return &VoucherHandler{voucherSvc: voucherSvc}
}

func (h *VoucherHandler) ListActive(w http.ResponseWriter, r *http.Request) {
	list, err := h.voucherSvc.ListActiveVouchers(r.Context(), requestRole(r))
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar voucher aktif berhasil dimuat.", list)
}

func (h *VoucherHandler) Validate(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var body struct {
		Code     string `json:"code"`
		Subtotal *int64 `json:"subtotal,omitempty"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.voucherSvc.ValidateVoucher(r.Context(), id.UserID, id.Role, body.Code, body.Subtotal)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Voucher valid dan dapat digunakan.", res)
}
