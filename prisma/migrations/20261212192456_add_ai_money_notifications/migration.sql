-- CreateEnum
CREATE TYPE "subscription_status" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "task_status" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "task_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "analysis_status" AS ENUM ('QUEUED', 'PROCESSING', 'NEEDS_REVIEW', 'CONFIRMED', 'FAILED');

-- CreateEnum
CREATE TYPE "ai_mode" AS ENUM ('PATIENT_ASSISTANT', 'DOCTOR_ASSISTANT', 'BOOKING_AGENT', 'CLINIC_ASSISTANT');

-- CreateEnum
CREATE TYPE "ai_message_role" AS ENUM ('USER', 'ASSISTANT', 'TOOL');

-- CreateEnum
CREATE TYPE "ai_action_type" AS ENUM ('BOOK_APPOINTMENT', 'CANCEL_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'SEND_REMINDER');

-- CreateEnum
CREATE TYPE "proposal_status" AS ENUM ('PROPOSED', 'CONFIRMED', 'REJECTED', 'EXECUTED', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('CASH', 'CARD_POS', 'PAYMOB', 'STRIPE');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "expense_category" AS ENUM ('RENT', 'SALARY', 'SUPPLIES', 'UTILITIES', 'EQUIPMENT', 'MARKETING', 'OTHER');

-- CreateEnum
CREATE TYPE "notification_type" AS ENUM ('APPOINTMENT', 'CONSENT', 'PAYMENT', 'AI', 'SECURITY', 'BREAK_GLASS', 'SYSTEM');

-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "notification_status" AS ENUM ('QUEUED', 'SENT', 'FAILED', 'READ');

-- DropIndex
DROP INDEX "appointments_service_id_idx";

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "price_monthly_piasters" INTEGER NOT NULL,
    "limits" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_subscriptions" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "status" "subscription_status" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_tasks" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "branch_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "task_status" NOT NULL DEFAULT 'TODO',
    "priority" "task_priority" NOT NULL DEFAULT 'MEDIUM',
    "assignee_member_id" UUID,
    "due_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
-- Edited by hand: the vector type is written with its schema, which is not on the search path.
CREATE TABLE "document_chunks" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "scope" "record_scope" NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" extensions.vector(1024) NOT NULL,
    "embedding_model" TEXT NOT NULL,
    "token_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "document_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_analyses" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "status" "analysis_status" NOT NULL DEFAULT 'QUEUED',
    "model" TEXT NOT NULL,
    "extracted" JSONB NOT NULL DEFAULT '{}',
    "summary_ar" TEXT,
    "summary_en" TEXT,
    "abnormal_count" INTEGER NOT NULL DEFAULT 0,
    "needs_doctor" BOOLEAN NOT NULL DEFAULT false,
    "result_record_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "document_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "mode" "ai_mode" NOT NULL,
    "subject_patient_id" UUID,
    "clinic_id" UUID,
    "title" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "role" "ai_message_role" NOT NULL,
    "content" TEXT NOT NULL,
    "model" TEXT,
    "prompt_version" TEXT,
    "retrieved_chunk_ids" UUID[],
    "latency_ms" INTEGER,
    "tokens_in" INTEGER,
    "tokens_out" INTEGER,
    "is_emergency_redirect" BOOLEAN NOT NULL DEFAULT false,
    "safety_flags" JSONB,
    "rating" SMALLINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_citations" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "chunk_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_citations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_action_proposals" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "action_type" "ai_action_type" NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "proposal_status" NOT NULL DEFAULT 'PROPOSED',
    "idempotency_key" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3),
    "executed_at" TIMESTAMPTZ(3),
    "result_ref" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_action_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_services" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "price_piasters" INTEGER NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "visit_type" "visit_type",
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "branch_id" UUID,
    "patient_id" UUID,
    "clinic_patient_id" UUID,
    "appointment_id" UUID,
    "number" TEXT NOT NULL,
    "status" "invoice_status" NOT NULL DEFAULT 'DRAFT',
    "subtotal_piasters" INTEGER NOT NULL,
    "discount_piasters" INTEGER NOT NULL DEFAULT 0,
    "total_piasters" INTEGER NOT NULL,
    "paid_piasters" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "issued_at" TIMESTAMPTZ(3),
    "due_at" TIMESTAMPTZ(3),
    "paid_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "service_id" UUID,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price_piasters" INTEGER NOT NULL,
    "total_piasters" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "method" "payment_method" NOT NULL,
    "provider_payment_id" TEXT,
    "amount_piasters" INTEGER NOT NULL,
    "status" "payment_status" NOT NULL DEFAULT 'PENDING',
    "idempotency_key" TEXT,
    "paid_at" TIMESTAMPTZ(3),
    "received_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "payment_id" UUID,
    "clinic_id" UUID NOT NULL,
    "amount_piasters" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "provider_refund_id" TEXT,
    "status" "payment_status" NOT NULL DEFAULT 'PENDING',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "branch_id" UUID,
    "category" "expense_category" NOT NULL,
    "amount_piasters" INTEGER NOT NULL,
    "spent_on" DATE NOT NULL,
    "member_id" UUID,
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" UUID NOT NULL,
    "provider" "payment_method" NOT NULL,
    "event_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "status" "notification_status" NOT NULL DEFAULT 'QUEUED',
    "dedupe_key" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id","type","channel")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");

-- CreateIndex
CREATE INDEX "clinic_subscriptions_clinic_id_idx" ON "clinic_subscriptions"("clinic_id");

-- CreateIndex
CREATE INDEX "clinic_subscriptions_plan_id_idx" ON "clinic_subscriptions"("plan_id");

-- CreateIndex
CREATE INDEX "clinic_tasks_clinic_id_status_idx" ON "clinic_tasks"("clinic_id", "status");

-- CreateIndex
CREATE INDEX "clinic_tasks_clinic_id_branch_id_idx" ON "clinic_tasks"("clinic_id", "branch_id");

-- CreateIndex
CREATE INDEX "clinic_tasks_clinic_id_assignee_member_id_idx" ON "clinic_tasks"("clinic_id", "assignee_member_id");

-- CreateIndex
CREATE INDEX "clinic_tasks_created_by_id_idx" ON "clinic_tasks"("created_by_id");

-- CreateIndex
CREATE INDEX "document_chunks_patient_id_scope_idx" ON "document_chunks"("patient_id", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "document_chunks_record_id_chunk_index_key" ON "document_chunks"("record_id", "chunk_index");

-- CreateIndex
CREATE INDEX "document_analyses_patient_id_status_idx" ON "document_analyses"("patient_id", "status");

-- CreateIndex
CREATE INDEX "document_analyses_file_id_idx" ON "document_analyses"("file_id");

-- CreateIndex
CREATE INDEX "document_analyses_result_record_id_idx" ON "document_analyses"("result_record_id");

-- CreateIndex
CREATE INDEX "ai_conversations_user_id_created_at_idx" ON "ai_conversations"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_conversations_subject_patient_id_idx" ON "ai_conversations"("subject_patient_id");

-- CreateIndex
CREATE INDEX "ai_conversations_clinic_id_idx" ON "ai_conversations"("clinic_id");

-- CreateIndex
CREATE INDEX "ai_messages_conversation_id_created_at_idx" ON "ai_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_citations_record_id_idx" ON "ai_citations"("record_id");

-- CreateIndex
CREATE INDEX "ai_citations_chunk_id_idx" ON "ai_citations"("chunk_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_citations_message_id_record_id_key" ON "ai_citations"("message_id", "record_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_action_proposals_idempotency_key_key" ON "ai_action_proposals"("idempotency_key");

-- CreateIndex
CREATE INDEX "ai_action_proposals_user_id_status_idx" ON "ai_action_proposals"("user_id", "status");

-- CreateIndex
CREATE INDEX "ai_action_proposals_message_id_idx" ON "ai_action_proposals"("message_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_services_clinic_id_id_key" ON "clinic_services"("clinic_id", "id");

-- CreateIndex
CREATE INDEX "invoices_clinic_id_status_idx" ON "invoices"("clinic_id", "status");

-- CreateIndex
CREATE INDEX "invoices_clinic_id_issued_at_idx" ON "invoices"("clinic_id", "issued_at");

-- CreateIndex
CREATE INDEX "invoices_clinic_id_branch_id_idx" ON "invoices"("clinic_id", "branch_id");

-- CreateIndex
CREATE INDEX "invoices_clinic_id_clinic_patient_id_idx" ON "invoices"("clinic_id", "clinic_patient_id");

-- CreateIndex
CREATE INDEX "invoices_clinic_id_appointment_id_idx" ON "invoices"("clinic_id", "appointment_id");

-- CreateIndex
CREATE INDEX "invoices_patient_id_idx" ON "invoices"("patient_id");

-- CreateIndex
CREATE INDEX "invoices_created_by_id_idx" ON "invoices"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_clinic_id_number_key" ON "invoices"("clinic_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_clinic_id_id_key" ON "invoices"("clinic_id", "id");

-- CreateIndex
CREATE INDEX "invoice_items_clinic_id_invoice_id_idx" ON "invoice_items"("clinic_id", "invoice_id");

-- CreateIndex
CREATE INDEX "invoice_items_clinic_id_service_id_idx" ON "invoice_items"("clinic_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "payments_clinic_id_invoice_id_idx" ON "payments"("clinic_id", "invoice_id");

-- CreateIndex
CREATE INDEX "payments_received_by_id_idx" ON "payments"("received_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_method_provider_payment_id_key" ON "payments"("method", "provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_invoice_id_id_key" ON "payments"("invoice_id", "id");

-- CreateIndex
CREATE INDEX "refunds_clinic_id_invoice_id_idx" ON "refunds"("clinic_id", "invoice_id");

-- CreateIndex
CREATE INDEX "refunds_invoice_id_payment_id_idx" ON "refunds"("invoice_id", "payment_id");

-- CreateIndex
CREATE INDEX "refunds_created_by_id_idx" ON "refunds"("created_by_id");

-- CreateIndex
CREATE INDEX "expenses_clinic_id_spent_on_idx" ON "expenses"("clinic_id", "spent_on");

-- CreateIndex
CREATE INDEX "expenses_clinic_id_branch_id_idx" ON "expenses"("clinic_id", "branch_id");

-- CreateIndex
CREATE INDEX "expenses_clinic_id_member_id_idx" ON "expenses"("clinic_id", "member_id");

-- CreateIndex
CREATE INDEX "expenses_created_by_id_idx" ON "expenses"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_provider_event_id_key" ON "webhook_events"("provider", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupe_key_key" ON "notifications"("dedupe_key");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications"("user_id", "read_at", "created_at");

-- CreateIndex
CREATE INDEX "system_settings_updated_by_id_idx" ON "system_settings"("updated_by_id");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_service_id_idx" ON "appointments"("clinic_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_clinic_id_id_key" ON "appointments"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_members_clinic_id_id_key" ON "clinic_members"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "files_id_patient_id_key" ON "files"("id", "patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "medical_records_id_patient_id_scope_key" ON "medical_records"("id", "patient_id", "scope");

-- AddForeignKey
ALTER TABLE "clinic_subscriptions" ADD CONSTRAINT "clinic_subscriptions_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_subscriptions" ADD CONSTRAINT "clinic_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_tasks" ADD CONSTRAINT "clinic_tasks_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_tasks" ADD CONSTRAINT "clinic_tasks_clinic_id_branch_id_fkey" FOREIGN KEY ("clinic_id", "branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_tasks" ADD CONSTRAINT "clinic_tasks_clinic_id_assignee_member_id_fkey" FOREIGN KEY ("clinic_id", "assignee_member_id") REFERENCES "clinic_members"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_tasks" ADD CONSTRAINT "clinic_tasks_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_service_id_fkey" FOREIGN KEY ("clinic_id", "service_id") REFERENCES "clinic_services"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_record_id_patient_id_scope_fkey" FOREIGN KEY ("record_id", "patient_id", "scope") REFERENCES "medical_records"("id", "patient_id", "scope") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_analyses" ADD CONSTRAINT "document_analyses_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_analyses" ADD CONSTRAINT "document_analyses_file_id_patient_id_fkey" FOREIGN KEY ("file_id", "patient_id") REFERENCES "files"("id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_analyses" ADD CONSTRAINT "document_analyses_result_record_id_patient_id_fkey" FOREIGN KEY ("result_record_id", "patient_id") REFERENCES "medical_records"("id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_subject_patient_id_fkey" FOREIGN KEY ("subject_patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_citations" ADD CONSTRAINT "ai_citations_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "ai_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_citations" ADD CONSTRAINT "ai_citations_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "medical_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_citations" ADD CONSTRAINT "ai_citations_chunk_id_fkey" FOREIGN KEY ("chunk_id") REFERENCES "document_chunks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_action_proposals" ADD CONSTRAINT "ai_action_proposals_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "ai_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_action_proposals" ADD CONSTRAINT "ai_action_proposals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_services" ADD CONSTRAINT "clinic_services_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_clinic_id_branch_id_fkey" FOREIGN KEY ("clinic_id", "branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_clinic_id_clinic_patient_id_fkey" FOREIGN KEY ("clinic_id", "clinic_patient_id") REFERENCES "clinic_patients"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_clinic_id_appointment_id_fkey" FOREIGN KEY ("clinic_id", "appointment_id") REFERENCES "appointments"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_clinic_id_invoice_id_fkey" FOREIGN KEY ("clinic_id", "invoice_id") REFERENCES "invoices"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_clinic_id_service_id_fkey" FOREIGN KEY ("clinic_id", "service_id") REFERENCES "clinic_services"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_clinic_id_invoice_id_fkey" FOREIGN KEY ("clinic_id", "invoice_id") REFERENCES "invoices"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_clinic_id_invoice_id_fkey" FOREIGN KEY ("clinic_id", "invoice_id") REFERENCES "invoices"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_invoice_id_payment_id_fkey" FOREIGN KEY ("invoice_id", "payment_id") REFERENCES "payments"("invoice_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_clinic_id_branch_id_fkey" FOREIGN KEY ("clinic_id", "branch_id") REFERENCES "clinic_branches"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_clinic_id_member_id_fkey" FOREIGN KEY ("clinic_id", "member_id") REFERENCES "clinic_members"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Search index for the AI (raw SQL: Prisma has no vector indexes, DATA-11).
-- HNSW finds the closest chunks by cosine distance without reading them all. Names from the extension
-- need their schema here and in queries, e.g. ORDER BY embedding OPERATOR(extensions.<=>) $1.
CREATE INDEX "document_chunks_embedding_hnsw"
  ON "document_chunks" USING hnsw ("embedding" extensions.vector_cosine_ops);

-- Unique for some rows only (raw SQL: partial indexes, DATA-11).
-- A clinic has one active subscription, next to any number of old ones.
CREATE UNIQUE INDEX "clinic_subscriptions_one_active"
  ON "clinic_subscriptions" ("clinic_id") WHERE "status" = 'ACTIVE';

-- An appointment is billed once. A deleted invoice makes room for a new one.
CREATE UNIQUE INDEX "invoices_one_per_appointment"
  ON "invoices" ("appointment_id")
  WHERE "appointment_id" IS NOT NULL AND "deleted_at" IS NULL;

-- Rules between columns (raw SQL: Prisma has no CHECK constraints, DATA-11).
-- Postgres skips a foreign key on two columns when one of them is empty, so a service always comes
-- with its clinic. The other tables here always have a clinic.
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_service_needs_clinic"
    CHECK ("service_id" IS NULL OR "clinic_id" IS NOT NULL);

-- Amounts are never negative, and money that moves is never zero.
ALTER TABLE "subscription_plans"
  ADD CONSTRAINT "subscription_plans_price_not_negative" CHECK ("price_monthly_piasters" >= 0);
ALTER TABLE "clinic_services"
  ADD CONSTRAINT "clinic_services_price_not_negative" CHECK ("price_piasters" >= 0),
  ADD CONSTRAINT "clinic_services_valid_duration" CHECK ("duration_minutes" > 0);
ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_amounts_not_negative" CHECK (
    "subtotal_piasters" >= 0 AND "discount_piasters" >= 0
    AND "total_piasters" >= 0 AND "paid_piasters" >= 0
  );
ALTER TABLE "invoice_items"
  ADD CONSTRAINT "invoice_items_valid_amounts"
    CHECK ("quantity" > 0 AND "unit_price_piasters" >= 0 AND "total_piasters" >= 0);
ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_piasters" > 0);
ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_amount_positive" CHECK ("amount_piasters" > 0);
ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_amount_positive" CHECK ("amount_piasters" > 0);

-- Row level security, on with no policies: only the app's own database user can read these tables.
ALTER TABLE "subscription_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinic_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinic_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_chunks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_analyses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_citations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_action_proposals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinic_services" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "refunds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expenses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "system_settings" ENABLE ROW LEVEL SECURITY;
