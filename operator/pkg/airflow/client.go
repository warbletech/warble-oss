// Package airflow is a thin REST client for Airflow's stable API (v1).
// Used by the operator to trigger ingestion / retrain DAGs from reconcilers.
package airflow

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

type Client struct {
	BaseURL  string
	Username string
	Password string
	HTTP     *http.Client
}

func New(baseURL, user, pass string) *Client {
	return &Client{
		BaseURL:  baseURL,
		Username: user,
		Password: pass,
		HTTP:     &http.Client{Timeout: 15 * time.Second},
	}
}

type DagRunRequest struct {
	DagRunID    string                 `json:"dag_run_id,omitempty"`
	Conf        map[string]interface{} `json:"conf,omitempty"`
	LogicalDate string                 `json:"logical_date,omitempty"`
}

type DagRunResponse struct {
	DagRunID string `json:"dag_run_id"`
	State    string `json:"state"`
	// Note is a free-form string set by the DAG task (e.g. JSON with indexed_documents).
	Note string `json:"note,omitempty"`
}

// TriggerDAG kicks off a DAG run and returns the run id.
func (c *Client) TriggerDAG(ctx context.Context, dagID string, conf map[string]interface{}) (*DagRunResponse, error) {
	body, _ := json.Marshal(DagRunRequest{
		DagRunID:    fmt.Sprintf("warble-%d", time.Now().UnixNano()),
		Conf:        conf,
		LogicalDate: time.Now().UTC().Format(time.RFC3339),
	})
	url := fmt.Sprintf("%s/api/v1/dags/%s/dagRuns", c.BaseURL, dagID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if c.Username != "" {
		req.SetBasicAuth(c.Username, c.Password)
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("airflow trigger %s: status %d", dagID, resp.StatusCode)
	}
	var out DagRunResponse
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	return &out, nil
}

// GetDagRun fetches the current state of a DAG run from Airflow's stable REST
// API (GET /api/v1/dags/{dag_id}/dagRuns/{dag_run_id}). The returned
// DagRunResponse.Note field carries any free-form message set by the DAG (the
// operator looks for an indexed_documents JSON key inside it).
func (c *Client) GetDagRun(ctx context.Context, dagID, runID string) (*DagRunResponse, error) {
	url := fmt.Sprintf("%s/api/v1/dags/%s/dagRuns/%s", c.BaseURL, dagID, runID)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	if c.Username != "" {
		req.SetBasicAuth(c.Username, c.Password)
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("airflow get dagRun %s/%s: status %d", dagID, runID, resp.StatusCode)
	}
	var out DagRunResponse
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	return &out, nil
}

// GetXComValue reads one XCom entry. Airflow 3.1 serves /api/v2; older
// servers still use /api/v1. A 404 on v2 falls through to v1. The ingest
// task returns the indexed document count as return_value because Airflow 3
// forbids task code from writing DagRun.note through the ORM.
func (c *Client) GetXComValue(ctx context.Context, dagID, runID, taskID, key string) (json.RawMessage, error) {
	paths := []string{
		fmt.Sprintf("%s/api/v2/dags/%s/dagRuns/%s/taskInstances/%s/xcomEntries/%s", c.BaseURL, dagID, runID, taskID, key),
		fmt.Sprintf("%s/api/v1/dags/%s/dagRuns/%s/taskInstances/%s/xcomEntries/%s", c.BaseURL, dagID, runID, taskID, key),
	}
	var last error
	for i, url := range paths {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		if err != nil {
			return nil, err
		}
		if c.Username != "" {
			req.SetBasicAuth(c.Username, c.Password)
		}
		resp, err := c.HTTP.Do(req)
		if err != nil {
			return nil, err
		}
		body, readErr := io.ReadAll(resp.Body)
		resp.Body.Close()
		if readErr != nil {
			return nil, readErr
		}
		if resp.StatusCode == http.StatusNotFound && i == 0 {
			last = fmt.Errorf("airflow xcom %s: status %d", key, resp.StatusCode)
			continue
		}
		if resp.StatusCode >= 400 {
			return nil, fmt.Errorf("airflow xcom %s: status %d", key, resp.StatusCode)
		}
		var payload struct {
			Value json.RawMessage `json:"value"`
		}
		if err := json.Unmarshal(body, &payload); err != nil {
			return nil, err
		}
		return payload.Value, nil
	}
	if last == nil {
		last = fmt.Errorf("airflow xcom %s: not found", key)
	}
	return nil, last
}
