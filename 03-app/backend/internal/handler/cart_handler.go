package handler

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

type CartHandler struct {
	cartSvc *service.CartService
}

func NewCartHandler(cartSvc *service.CartService) *CartHandler {
	return &CartHandler{cartSvc: cartSvc}
}

func (h *CartHandler) GetCart(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	cart, err := h.cartSvc.GetCart(r.Context(), id.UserID, id.Role)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Keranjang berhasil dimuat.", cart)
}

func (h *CartHandler) AddItem(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var body struct {
		VariantID string `json:"variant_id"`
		Qty       int32  `json:"qty"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	variantID, err := uuid.Parse(body.VariantID)
	if err != nil {
		httpresp.Unprocessable(w, "ID varian tidak valid.", httpresp.FieldErr("variant_id", "INVALID_UUID", "ID varian tidak valid."))
		return
	}
	cart, err := h.cartSvc.AddItem(r.Context(), id.UserID, id.Role, variantID, body.Qty)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Produk berhasil ditambahkan ke keranjang.", cart)
}

func (h *CartHandler) UpdateItem(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	variantID, err := uuid.Parse(chi.URLParam(r, "variantId"))
	if err != nil {
		httpresp.Unprocessable(w, "ID varian tidak valid.", httpresp.FieldErr("variantId", "INVALID_UUID", "ID varian tidak valid."))
		return
	}
	var body struct {
		Qty int32 `json:"qty"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	cart, err := h.cartSvc.UpdateItemQty(r.Context(), id.UserID, id.Role, variantID, body.Qty)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Jumlah barang berhasil diperbarui.", cart)
}

func (h *CartHandler) DeleteItem(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	variantID, err := uuid.Parse(chi.URLParam(r, "variantId"))
	if err != nil {
		httpresp.Unprocessable(w, "ID varian tidak valid.", httpresp.FieldErr("variantId", "INVALID_UUID", "ID varian tidak valid."))
		return
	}
	cart, err := h.cartSvc.DeleteItem(r.Context(), id.UserID, id.Role, variantID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Item berhasil dihapus dari keranjang.", cart)
}

func (h *CartHandler) MergeCart(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var body struct {
		Items []struct {
			VariantID string `json:"variant_id"`
			Qty       int32  `json:"qty"`
		} `json:"items"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	mergeItems := make([]service.CartMergeItemInput, 0, len(body.Items))
	for _, it := range body.Items {
		vid, err := uuid.Parse(it.VariantID)
		if err != nil {
			httpresp.Unprocessable(w, "ID varian tidak valid.", httpresp.FieldErr("variant_id", "INVALID_UUID", "ID varian pada keranjang lokal tidak valid."))
			return
		}
		mergeItems = append(mergeItems, service.CartMergeItemInput{
			VariantID: vid,
			Qty:       it.Qty,
		})
	}
	cart, err := h.cartSvc.MergeCart(r.Context(), id.UserID, id.Role, mergeItems)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Keranjang berhasil digabungkan.", cart)
}
