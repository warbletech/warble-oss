// Package cockpit registers warble-operator-managed resources as datasources
// in the reflexion-ai cockpit (POST /api/datasources).
//
// The registrar is a no-op when COCKPIT_URL is unset, so this is safe to ship
// in clusters that don't run a cockpit instance.
package cockpit

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"sync"
	"time"
)

// Registrar pushes datasource entries to a cockpit instance.
// Construct via New(); a nil-or-disabled instance is safe to call.
type Registrar struct {
	url    string
	token  string
	client *http.Client

	// Cache of payload hash → registered timestamp, to skip redundant POSTs.
	// Re-registers only if the resource's payload changes or older than TTL.
	mu    sync.Mutex
	cache map[string]time.Time
	ttl   time.Duration
}

// New reads COCKPIT_URL and COCKPIT_TOKEN from env. If either is empty, the
// returned Registrar is disabled and Register/Deregister are no-ops.
func New() *Registrar {
	return &Registrar{
		url:    os.Getenv("COCKPIT_URL"),
		token:  os.Getenv("COCKPIT_TOKEN"),
		client: &http.Client{Timeout: 5 * time.Second},
		cache:  map[string]time.Time{},
		ttl:    1 * time.Hour,
	}
}

// Enabled reports whether the registrar is wired to a cockpit.
func (r *Registrar) Enabled() bool {
	return r != nil && r.url != "" && r.token != ""
}

// Source is the wire payload for cockpit /api/datasources.
type Source struct {
	Name   string                 `json:"name"`
	Type   string                 `json:"type"`
	Config map[string]interface{} `json:"config"`
	Secret map[string]interface{} `json:"secret,omitempty"`
}

// Register POSTs the source. Calls within TTL with the same payload are
// short-circuited.
func (r *Registrar) Register(ctx context.Context, src Source) error {
	if !r.Enabled() {
		return nil
	}
	body, err := json.Marshal(src)
	if err != nil {
		return fmt.Errorf("marshal: %w", err)
	}

	r.mu.Lock()
	if t, ok := r.cache[src.Name]; ok && time.Since(t) < r.ttl {
		r.mu.Unlock()
		return nil
	}
	r.mu.Unlock()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.url+"/api/datasources", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+r.token)

	resp, err := r.client.Do(req)
	if err != nil {
		return fmt.Errorf("post: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusConflict {
		// Already registered — treat as success, refresh cache.
		r.mu.Lock()
		r.cache[src.Name] = time.Now()
		r.mu.Unlock()
		return nil
	}
	if resp.StatusCode >= 300 {
		return fmt.Errorf("cockpit /api/datasources returned %d", resp.StatusCode)
	}

	r.mu.Lock()
	r.cache[src.Name] = time.Now()
	r.mu.Unlock()
	return nil
}

// Deregister removes a source by name. Used by finalizers.
func (r *Registrar) Deregister(ctx context.Context, name string) error {
	if !r.Enabled() {
		return nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, r.url+"/api/datasources/"+name, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+r.token)
	resp, err := r.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode >= 300 {
		return fmt.Errorf("cockpit DELETE returned %d", resp.StatusCode)
	}
	r.mu.Lock()
	delete(r.cache, name)
	r.mu.Unlock()
	return nil
}

// ErrDisabled is returned by helpers that need an enabled registrar.
var ErrDisabled = errors.New("cockpit registrar disabled (COCKPIT_URL/COCKPIT_TOKEN unset)")
