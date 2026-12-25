package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

type CatalogHandler struct {
	catalogSvc *service.CatalogService
}

func NewCatalogHandler(catalogSvc *service.CatalogService) *CatalogHandler {
	return &CatalogHandler{catalogSvc: catalogSvc}
}

func requestRole(r *http.Request) string {
	if id, ok := middleware.GetAuthIdentity(r.Context()); ok {
		return id.Role
	}
	return service.RoleGuest
}

func (h *CatalogHandler) GetStorefront(w http.ResponseWriter, r *http.Request) {
	data, err := h.catalogSvc.GetStorefront(r.Context(), requestRole(r))
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Data etalase berhasil dimuat.", data)
}

func (h *CatalogHandler) ListProducts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var inStockOnly *bool
	if raw := strings.TrimSpace(q.Get("in_stock_only")); raw != "" {
		b, err := strconv.ParseBool(raw)
		if err != nil {
			httpresp.Unprocessable(w, "Parameter in_stock_only tidak valid.", httpresp.FieldErr("in_stock_only", "VALIDATION_ERROR", "Gunakan true atau false."))
			return
		}
		inStockOnly = &b
	}

	page := 1
	if raw := strings.TrimSpace(q.Get("page")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 {
			httpresp.Unprocessable(w, "Parameter page tidak valid.", httpresp.FieldErr("page", "VALIDATION_ERROR", "Page minimal 1."))
			return
		}
		page = n
	}

	limit := 20
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 100 {
			httpresp.Unprocessable(w, "Parameter limit tidak valid.", httpresp.FieldErr("limit", "VALIDATION_ERROR", "Limit harus antara 1 dan 100."))
			return
		}
		limit = n
	}

	res, err := h.catalogSvc.ListProducts(r.Context(), requestRole(r), service.CatalogFilter{
		Query:        q.Get("q"),
		CategorySlug: q.Get("category"),
		Size:         q.Get("size"),
		ReleasePhase: q.Get("release_phase"),
		Tag:          q.Get("tag"),
		InStockOnly:  inStockOnly,
		Sort:         q.Get("sort"),
		Page:         page,
		Limit:        limit,
	})
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar produk berhasil dimuat.", res)
}

func (h *CatalogHandler) GetProductBySlug(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	detail, err := h.catalogSvc.GetProductBySlug(r.Context(), requestRole(r), slug)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Detail produk berhasil dimuat.", detail)
}

func (h *CatalogHandler) ListFAQs(w http.ResponseWriter, r *http.Request) {
	res, err := h.catalogSvc.ListFAQs(r.Context())
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar FAQ berhasil dimuat.", res)
}
