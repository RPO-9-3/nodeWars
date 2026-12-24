package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomRequiresSession(t *testing.T) {
	meta := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/auth/me" {
			t.Errorf("unexpected path %s", r.URL.Path)
		}
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer meta.Close()
	t.Setenv("META_URL", meta.URL)
	mux := http.NewServeMux()
	registerRooms(mux, nil)
	for _, tc := range []struct {
		method, kind, cookie string
		want                 int
	}{
		{"GET", "", "", 405},
		{"POST", "text/plain", "", 415},
		{"POST", "application/json", "", 401},
		{"POST", "application/json", "nw_session=expired", 401},
	} {
		r := httptest.NewRequest(tc.method, "/api/rooms", nil)
		r.Header.Set("Content-Type", tc.kind)
		r.Header.Set("Cookie", tc.cookie)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Errorf("%+v: got %d", tc, w.Code)
		}
	}
}

func TestJoinValidation(t *testing.T) {
	meta := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"id":42}`))
	}))
	defer meta.Close()
	t.Setenv("META_URL", meta.URL)
	mux := http.NewServeMux()
	registerRooms(mux, nil)
	for _, body := range []string{"{}", `{"code":"ABC"}`, `{"code":"000000"}`, `{"code":"ABCDEF"}{}`, `{"code":"AB:DEF"}`} {
		req := httptest.NewRequest("POST", "/api/rooms/join", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: "nw_session", Value: "test"})
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != 400 {
			t.Errorf("%s: got %d", body, w.Code)
		}
	}
}

func TestSocketRequiresSessionAndUpgrade(t *testing.T) {
	meta := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"id":42}`))
	}))
	defer meta.Close()
	t.Setenv("META_URL", meta.URL)
	mux := http.NewServeMux()
	registerRooms(mux, nil)
	for _, authenticated := range []bool{false, true} {
		req := httptest.NewRequest("GET", "/api/rooms/ws", nil)
		if authenticated {
			req.AddCookie(&http.Cookie{Name: "nw_session", Value: "test"})
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if !authenticated && w.Code != 401 || authenticated && w.Code != 426 {
			t.Errorf("authenticated=%t: got %d", authenticated, w.Code)
		}
	}
}
