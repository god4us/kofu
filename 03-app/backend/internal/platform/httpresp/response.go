package httpresp

import (
	"encoding/json"
	"net/http"
)

type FieldError struct {
	Field   *string `json:"field"`
	Code    string  `json:"code"`
	Message string  `json:"message"`
}

type Envelope struct {
	Success bool         `json:"success"`
	Message string       `json:"message"`
	Data    any          `json:"data"`
	Errors  []FieldError `json:"errors"`
}

func JSON(w http.ResponseWriter, status int, message string, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(Envelope{
		Success: status >= 200 && status < 300,
		Message: message,
		Data:    data,
		Errors:  nil,
	})
}

func Error(w http.ResponseWriter, status int, message string, errs ...FieldError) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if len(errs) == 0 {
		errs = []FieldError{{Code: http.StatusText(status), Message: message}}
	}
	_ = json.NewEncoder(w).Encode(Envelope{
		Success: false,
		Message: message,
		Data:    nil,
		Errors:  errs,
	})
}

func FieldErr(field, code, message string) FieldError {
	f := field
	return FieldError{Field: &f, Code: code, Message: message}
}

func CodeErr(code, message string) FieldError {
	return FieldError{Field: nil, Code: code, Message: message}
}

func OK(w http.ResponseWriter, message string, data any) {
	JSON(w, http.StatusOK, message, data)
}

func Created(w http.ResponseWriter, message string, data any) {
	JSON(w, http.StatusCreated, message, data)
}

func BadRequest(w http.ResponseWriter, message string, errs ...FieldError) {
	Error(w, http.StatusBadRequest, message, errs...)
}

func Unauthorized(w http.ResponseWriter, code, message string) {
	Error(w, http.StatusUnauthorized, message, CodeErr(code, message))
}

func Forbidden(w http.ResponseWriter, code, message string) {
	Error(w, http.StatusForbidden, message, CodeErr(code, message))
}

func NotFound(w http.ResponseWriter, code, message string) {
	Error(w, http.StatusNotFound, message, CodeErr(code, message))
}

func Conflict(w http.ResponseWriter, code, message string) {
	Error(w, http.StatusConflict, message, CodeErr(code, message))
}

func Unprocessable(w http.ResponseWriter, message string, errs ...FieldError) {
	Error(w, http.StatusUnprocessableEntity, message, errs...)
}

func TooManyRequests(w http.ResponseWriter, code, message string) {
	Error(w, http.StatusTooManyRequests, message, CodeErr(code, message))
}

func InternalError(w http.ResponseWriter, message string) {
	Error(w, http.StatusInternalServerError, message, CodeErr("INTERNAL_ERROR", message))
}

func BadGateway(w http.ResponseWriter, code, message string) {
	Error(w, http.StatusBadGateway, message, CodeErr(code, message))
}
