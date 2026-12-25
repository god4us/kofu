package handler

import (
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

type AdminHandler struct {
	adminSvc *service.AdminService
}

func NewAdminHandler(adminSvc *service.AdminService) *AdminHandler {
	return &AdminHandler{adminSvc: adminSvc}
}

func adminActorFromReq(r *http.Request) (service.AdminActor, bool) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		return service.AdminActor{}, false
	}
	return service.AdminActor{
		UserID:    id.UserID,
		Username:  id.Username,
		IPAddress: r.RemoteAddr,
		RequestID: middleware.GetRequestID(r.Context()),
	}, true
}

func parsePageLimit(r *http.Request, defaultLimit int) (int, int) {
	page := 1
	limit := defaultLimit
	if raw := strings.TrimSpace(r.URL.Query().Get("page")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			page = n
		}
	}
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 100 {
			limit = n
		}
	}
	return page, limit
}

func (h *AdminHandler) Dashboard(w http.ResponseWriter, r *http.Request) {
	res, err := h.adminSvc.GetDashboard(r.Context())
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Ringkasan dashboard berhasil dimuat.", res)
}

func (h *AdminHandler) UploadImage(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	// Limit multipart upload body to 6 MB explicitly.
	r.Body = http.MaxBytesReader(w, r.Body, 6<<20)
	if err := r.ParseMultipartForm(6 << 20); err != nil {
		httpresp.Unprocessable(w, "Ukuran file melebihi batas maksimal 5 MB.", httpresp.FieldErr("file", "IMAGE_TOO_LARGE", "Ukuran file maksimal 5 MB."))
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		httpresp.Unprocessable(w, "File gambar wajib diunggah.", httpresp.FieldErr("file", "VALIDATION_ERROR", "Sertakan field file."))
		return
	}
	defer func() { _ = file.Close() }()

	data, err := io.ReadAll(io.LimitReader(file, (5<<20)+1))
	if err != nil {
		httpresp.BadRequest(w, "Gagal membaca file unggahan.")
		return
	}
	url, err := h.adminSvc.UploadImage(r.Context(), actor, header.Filename, header.Header.Get("Content-Type"), data)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "Gambar berhasil diunggah.", map[string]string{"url": url})
}

// Products
func (h *AdminHandler) ListProducts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var catID *uuid.UUID
	if raw := strings.TrimSpace(q.Get("category_id")); raw != "" {
		parsed, err := uuid.Parse(raw)
		if err != nil {
			httpresp.Unprocessable(w, "category_id tidak valid.", httpresp.FieldErr("category_id", "INVALID_UUID", "UUID tidak valid."))
			return
		}
		catID = &parsed
	}
	var isActive *bool
	if raw := strings.TrimSpace(q.Get("is_active")); raw != "" {
		if b, err := strconv.ParseBool(raw); err == nil {
			isActive = &b
		}
	}
	page, limit := parsePageLimit(r, 20)
	res, err := h.adminSvc.ListAdminProducts(r.Context(), q.Get("q"), catID, isActive, page, limit)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar produk admin berhasil dimuat.", res)
}

func (h *AdminHandler) GetProduct(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID produk tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	res, err := h.adminSvc.GetAdminProduct(r.Context(), id)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Detail produk berhasil dimuat.", res)
}

func (h *AdminHandler) CreateProduct(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.AdminProductInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.CreateAdminProduct(r.Context(), actor, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "Produk berhasil ditambahkan.", res)
}

func (h *AdminHandler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID produk tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var in service.AdminProductInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.UpdateAdminProduct(r.Context(), actor, id, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Produk berhasil diperbarui.", res)
}

func (h *AdminHandler) ArchiveProduct(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID produk tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	res, err := h.adminSvc.ArchiveAdminProduct(r.Context(), actor, id)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Status produk berhasil diperbarui.", res)
}

// Orders
func (h *AdminHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, limit := parsePageLimit(r, 20)
	res, err := h.adminSvc.ListAdminOrders(r.Context(), q.Get("status"), q.Get("q"), page, limit)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar pesanan admin berhasil dimuat.", res)
}

func (h *AdminHandler) ProcessOrder(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var body struct {
		Version int32 `json:"version"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.adminSvc.ProcessOrder(r.Context(), actor, id, body.Version)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pesanan diproses.", res)
}

func (h *AdminHandler) ShipOrder(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var in service.AdminShipOrderInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.ShipOrder(r.Context(), actor, id, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pesanan berhasil dikirim.", res)
}

func (h *AdminHandler) HoldOrder(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var body struct {
		Version int32  `json:"version"`
		Hold    bool   `json:"is_auto_complete_held"`
		Reason  string `json:"reason"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.adminSvc.HoldOrder(r.Context(), actor, id, body.Version, body.Hold, body.Reason)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Status penahanan auto-complete diperbarui.", res)
}

func (h *AdminHandler) CompleteOrder(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var body struct {
		Version int32 `json:"version"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.adminSvc.AdminCompleteOrder(r.Context(), actor, id, body.Version)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pesanan diselesaikan.", res)
}

func (h *AdminHandler) CancelOrder(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pesanan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var body struct {
		Version int32  `json:"version"`
		Reason  string `json:"reason"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.adminSvc.AdminCancelOrder(r.Context(), actor, id, body.Version, body.Reason)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pesanan dibatalkan dan stok dikembalikan.", res)
}

// Vouchers
func (h *AdminHandler) ListVouchers(w http.ResponseWriter, r *http.Request) {
	res, err := h.adminSvc.ListAdminVouchers(r.Context())
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar voucher berhasil dimuat.", res)
}

func (h *AdminHandler) CreateVoucher(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.AdminVoucherInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.CreateAdminVoucher(r.Context(), actor, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "Voucher berhasil dibuat.", res)
}

func (h *AdminHandler) UpdateVoucher(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID voucher tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var in service.AdminVoucherInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.UpdateAdminVoucher(r.Context(), actor, id, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Voucher berhasil diperbarui.", res)
}

func (h *AdminHandler) DeleteVoucher(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID voucher tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	if err := h.adminSvc.DeleteAdminVoucher(r.Context(), actor, id); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Voucher berhasil dihapus.", nil)
}

// Customers
func (h *AdminHandler) ListCustomers(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var optIn *bool
	if raw := strings.TrimSpace(q.Get("wa_promo_opt_in")); raw != "" {
		if b, err := strconv.ParseBool(raw); err == nil {
			optIn = &b
		}
	}
	page, limit := parsePageLimit(r, 20)
	res, err := h.adminSvc.ListAdminCustomers(r.Context(), q.Get("q"), q.Get("role"), optIn, page, limit)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar pelanggan berhasil dimuat.", res)
}

func (h *AdminHandler) OverrideCustomerTier(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID pelanggan tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var body struct {
		Role   string `json:"role"`
		Reason string `json:"reason"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.adminSvc.OverrideCustomerTier(r.Context(), actor, id, body.Role, body.Reason)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Tier pelanggan berhasil diperbarui.", res)
}

func (h *AdminHandler) ExportWaCSV(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	data, _, err := h.adminSvc.ExportWaOptInCSV(r.Context(), actor)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="kofu-wa-opt-in.csv"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// CMS
func (h *AdminHandler) GetCMS(w http.ResponseWriter, r *http.Request) {
	res, err := h.adminSvc.GetCMS(r.Context())
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Data CMS berhasil dimuat.", res)
}

func (h *AdminHandler) CreateBanner(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.BannerInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.CreateBanner(r.Context(), actor, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "Banner berhasil ditambahkan.", res)
}

func (h *AdminHandler) UpdateBanner(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID banner tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var in service.BannerInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.UpdateBanner(r.Context(), actor, id, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Banner berhasil diperbarui.", res)
}

func (h *AdminHandler) DeleteBanner(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID banner tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	if err := h.adminSvc.DeleteBanner(r.Context(), actor, id); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Banner berhasil dihapus.", nil)
}

func (h *AdminHandler) CreateFAQ(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.FAQInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.CreateFAQ(r.Context(), actor, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "FAQ berhasil ditambahkan.", res)
}

func (h *AdminHandler) UpdateFAQ(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID FAQ tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var in service.FAQInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.UpdateFAQ(r.Context(), actor, id, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "FAQ berhasil diperbarui.", res)
}

func (h *AdminHandler) DeleteFAQ(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID FAQ tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	if err := h.adminSvc.DeleteFAQ(r.Context(), actor, id); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "FAQ berhasil dihapus.", nil)
}

func (h *AdminHandler) CreateCategory(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.CategoryInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.CreateCategory(r.Context(), actor, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "Kategori berhasil ditambahkan.", res)
}

func (h *AdminHandler) UpdateCategory(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID kategori tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var in service.CategoryInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.UpdateCategory(r.Context(), actor, id, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Kategori berhasil diperbarui.", res)
}

func (h *AdminHandler) DeleteCategory(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID kategori tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	if err := h.adminSvc.DeleteCategory(r.Context(), actor, id); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Kategori berhasil dihapus.", nil)
}

func (h *AdminHandler) CreateSizeGuide(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.SizeGuideInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.CreateSizeGuide(r.Context(), actor, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "Panduan ukuran berhasil ditambahkan.", res)
}

func (h *AdminHandler) UpdateSizeGuide(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID panduan ukuran tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	var in service.SizeGuideInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.adminSvc.UpdateSizeGuide(r.Context(), actor, id, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Panduan ukuran berhasil diperbarui.", res)
}

func (h *AdminHandler) DeleteSizeGuide(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID panduan ukuran tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "UUID tidak valid."))
		return
	}
	if err := h.adminSvc.DeleteSizeGuide(r.Context(), actor, id); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Panduan ukuran berhasil dihapus.", nil)
}

// Settings & Audit Logs
func (h *AdminHandler) GetSettings(w http.ResponseWriter, r *http.Request) {
	res, err := h.adminSvc.GetSettings(r.Context())
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pengaturan sistem berhasil dimuat.", res)
}

func (h *AdminHandler) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromReq(r)
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var updates map[string]any
	if !decodeJSON(w, r, &updates) {
		return
	}
	res, err := h.adminSvc.UpdateSettings(r.Context(), actor, updates)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Pengaturan sistem berhasil diperbarui.", res)
}

func (h *AdminHandler) ListAuditLogs(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, limit := parsePageLimit(r, 20)
	res, err := h.adminSvc.ListAuditLogs(r.Context(), q.Get("entity_type"), q.Get("action"), page, limit)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Audit log berhasil dimuat.", res)
}
