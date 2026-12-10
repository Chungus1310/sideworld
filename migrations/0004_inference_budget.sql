ALTER TABLE model_health ADD COLUMN input_price REAL;
ALTER TABLE model_health ADD COLUMN output_price REAL;
ALTER TABLE inference_runs ADD COLUMN cost_micros INTEGER NOT NULL DEFAULT 0 CHECK(cost_micros>=0);
CREATE INDEX inference_paid_day ON inference_runs(day,cost_micros) WHERE cost_micros>0;
