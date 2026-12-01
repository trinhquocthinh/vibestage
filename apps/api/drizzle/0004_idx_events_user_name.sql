-- Bổ sung chỉ mục phụ trợ tra cứu sự kiện theo thành viên phục vụ khử trùng pro_intent_clicked (SPEC-017, [LOW-E2-02]).
CREATE INDEX IF NOT EXISTS idx_events_user_name
  ON product_events (user_id, name)
  WHERE user_id IS NOT NULL;
