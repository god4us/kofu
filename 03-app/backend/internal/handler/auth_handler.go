package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"kofu-backend/internal/config"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/service"
)

const RefreshCookieName = "kofu_refresh_token"

type AuthHandler struct {
	authSvc *service.AuthService
	cfg     *config.Config
}

func NewAuthHandler(authSvc *service.AuthService, cfg *config.Config) *AuthHandler {
	return &AuthHandler{authSvc: authSvc, cfg: cfg}
}

func writeServiceError(w http.ResponseWriter, err error) {
	var appErr *service.AppError
	if errors.As(err, &appErr) {
		if appErr.Field != "" {
			httpresp.Error(w, appErr.Status, appErr.Message, httpresp.FieldErr(appErr.Field, appErr.Code, appErr.Message))
		} else {
			httpresp.Error(w, appErr.Status, appErr.Message, httpresp.CodeErr(appErr.Code, appErr.Message))
		}
		return
	}
	httpresp.InternalError(w, "Terjadi kesalahan pada server. Silakan coba lagi.")
}

func (h *AuthHandler) setRefreshCookie(w http.ResponseWriter, token string, expiresAt time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     RefreshCookieName,
		Value:    token,
		Path:     "/api/v1/auth",
		Domain:   h.cfg.CookieDomain,
		Expires:  expiresAt,
		HttpOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: h.cfg.CookieSameSite,
	})
}

func (h *AuthHandler) clearRefreshCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     RefreshCookieName,
		Value:    "",
		Path:     "/api/v1/auth",
		Domain:   h.cfg.CookieDomain,
		MaxAge:   -1,
		Expires:  time.Unix(0, 0),
		HttpOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: h.cfg.CookieSameSite,
	})
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		httpresp.BadRequest(w, "Format data JSON tidak valid.", httpresp.CodeErr("INVALID_JSON", err.Error()))
		return false
	}
	return true
}

func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	var in service.RegisterInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.authSvc.Register(r.Context(), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	httpresp.Created(w, "Akun berhasil dibuat. Masukkan kode OTP yang dikirim ke WhatsApp Anda.", res)
}

func (h *AuthHandler) VerifyWaOtp(w http.ResponseWriter, r *http.Request) {
	var in service.VerifyWaOtpInput
	if !decodeJSON(w, r, &in) {
		return
	}
	in.DeviceInfo = r.UserAgent()
	res, err := h.authSvc.VerifyWaOtp(r.Context(), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	h.setRefreshCookie(w, res.RefreshToken, res.RefreshExpiresAt)
	httpresp.OK(w, "Nomor WhatsApp berhasil diverifikasi.", res)
}

func (h *AuthHandler) ResendOtp(w http.ResponseWriter, r *http.Request) {
	var in service.ResendOtpInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.authSvc.ResendOtp(r.Context(), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	httpresp.OK(w, "Kode OTP baru telah dikirim ke WhatsApp Anda.", res)
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var in service.LoginInput
	if !decodeJSON(w, r, &in) {
		return
	}
	in.DeviceInfo = r.UserAgent()
	res, err := h.authSvc.Login(r.Context(), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	h.setRefreshCookie(w, res.RefreshToken, res.RefreshExpiresAt)
	httpresp.OK(w, "Berhasil masuk ke akun Kofu.", res)
}

func (h *AuthHandler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	var in service.ForgotPasswordInput
	if !decodeJSON(w, r, &in) {
		return
	}
	res, err := h.authSvc.ForgotPassword(r.Context(), in)
	if err != nil {
		writeServiceError(w, err)
		return
	}
	httpresp.OK(w, "Kode OTP reset password telah dikirim ke WhatsApp terdaftar.", res)
}

func (h *AuthHandler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	var in service.ResetPasswordInput
	if !decodeJSON(w, r, &in) {
		return
	}
	if err := h.authSvc.ResetPassword(r.Context(), in); err != nil {
		writeServiceError(w, err)
		return
	}
	h.clearRefreshCookie(w)
	httpresp.OK(w, "Password berhasil diperbarui. Silakan masuk dengan password baru.", nil)
}

func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(RefreshCookieName)
	if err != nil {
		httpresp.Unauthorized(w, "REFRESH_TOKEN_MISSING", "Sesi login tidak ditemukan.")
		return
	}
	res, err := h.authSvc.Refresh(r.Context(), cookie.Value, r.UserAgent())
	if err != nil {
		h.clearRefreshCookie(w)
		writeServiceError(w, err)
		return
	}
	h.setRefreshCookie(w, res.RefreshToken, res.RefreshExpiresAt)
	httpresp.OK(w, "Sesi berhasil diperbarui.", res)
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(RefreshCookieName); err == nil {
		_ = h.authSvc.Logout(r.Context(), cookie.Value)
	}
	h.clearRefreshCookie(w)
	httpresp.OK(w, "Anda telah keluar dari akun.", nil)
}
