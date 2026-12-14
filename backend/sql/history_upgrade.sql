-- History page upgrade for dbo.compose_email (Tesepr_invoice_Demo).
-- The app runs the same steps automatically on startup (backend/schema.py);
-- this file is only for running it by hand in SSMS if you prefer.
-- Safe to run more than once: it only ADDS columns/index if missing.

IF COL_LENGTH('dbo.compose_email', 'batch_id') IS NULL
    ALTER TABLE dbo.compose_email ADD batch_id NVARCHAR(36) NULL;   -- one id per "Send" click
GO
IF COL_LENGTH('dbo.compose_email', 'recipient_name') IS NULL
    ALTER TABLE dbo.compose_email ADD recipient_name NVARCHAR(200) NULL;  -- name from the bulk file
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = 'IX_compose_email_batch' AND object_id = OBJECT_ID('dbo.compose_email'))
    CREATE INDEX IX_compose_email_batch ON dbo.compose_email (batch_id, status);
GO
-- Rows sent before this upgrade (batch_id IS NULL) are grouped into sends
-- by the app on its next start.
