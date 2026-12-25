package handler

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

type AccountHandler struct {
	accountSvc *service.AccountService
}

func NewAccountHandler(accountSvc *service.AccountService) *AccountHandler {
	return &AccountHandler{accountSvc: accountSvc}
}

func (h *AccountHandler) GetMe(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	profile, err := h.accountSvc.GetProfile(r.Context(), id.UserID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Profil berhasil dimuat.", profile)
}

func (h *AccountHandler) UpdateMe(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.UpdateProfileInput
	if !decodeJSON(w, r, &in) {
		return
	}
	profile, err := h.accountSvc.UpdateProfile(r.Context(), id.UserID, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Profil berhasil diperbarui.", profile)
}

func (h *AccountHandler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.ChangePasswordInput
	if !decodeJSON(w, r, &in) {
		return
	}
	if err := h.accountSvc.ChangePassword(r.Context(), id.UserID, in); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Password berhasil diperbarui.", nil)
}

func (h *AccountHandler) ListAddresses(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	list, err := h.accountSvc.ListAddresses(r.Context(), id.UserID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Daftar alamat berhasil dimuat.", list)
}

func (h *AccountHandler) CreateAddress(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	var in service.AddressInput
	if !decodeJSON(w, r, &in) {
		return
	}
	created, err := h.accountSvc.CreateAddress(r.Context(), id.UserID, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.Created(w, "Alamat baru berhasil ditambahkan.", created)
}

func (h *AccountHandler) UpdateAddress(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	addrID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID alamat tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID alamat tidak valid."))
		return
	}
	var in service.AddressInput
	if !decodeJSON(w, r, &in) {
		return
	}
	updated, err := h.accountSvc.UpdateAddress(r.Context(), id.UserID, addrID, in)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Alamat berhasil diperbarui.", updated)
}

func (h *AccountHandler) DeleteAddress(w http.ResponseWriter, r *http.Request) {
	id, ok := middleware.GetAuthIdentity(r.Context())
	if !ok {
		httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
		return
	}
	addrID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpresp.Unprocessable(w, "ID alamat tidak valid.", httpresp.FieldErr("id", "INVALID_UUID", "ID alamat tidak valid."))
		return
	}
	if err := h.accountSvc.DeleteAddress(r.Context(), id.UserID, addrID); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpresp.OK(w, "Alamat berhasil dihapus.", nil)
}
