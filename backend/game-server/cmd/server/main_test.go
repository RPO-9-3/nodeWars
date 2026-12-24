package main

import (
	"context"
	"errors"
	"net/http/httptest"
	"testing"
)

func TestHealth(t *testing.T) {
	var failure error
	handler := routes(func(ctx context.Context) error {
		if _, ok := ctx.Deadline(); !ok {
			t.Fatal("missing ping deadline")
		}
		return failure
	})
	for _, test := range []struct {
		method, path string
		err          error
		code         int
		body         string
	}{
		{"GET", "/health", nil, 200, `{"status":"ok","redis":"up"}`},
		{"GET", "/health", errors.New("connection failed"), 503, `{"status":"unavailable","redis":"down"}`},
		{"GET", "/health", nil, 200, `{"status":"ok","redis":"up"}`},
		{"POST", "/health", nil, 405, ""},
		{"GET", "/", nil, 404, ""},
	} {
		failure = test.err
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(test.method, test.path, nil))
		if w.Code != test.code {
			t.Errorf("%s %s: got %d, want %d", test.method, test.path, w.Code, test.code)
		}
		if test.body != "" && (w.Body.String() != test.body+"\n" || w.Header().Get("Content-Type") != "application/json") {
			t.Errorf("unexpected response: %s", w.Body.String())
		}
	}
}
