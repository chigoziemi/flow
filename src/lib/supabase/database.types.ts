// Generated from the Supabase schema. Regenerate after migrations:
//   npx supabase gen types typescript --project-id bpkiuyetzzabrylqoxel > src/lib/supabase/database.types.ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      api_tokens: {
        Row: { created_at: string; hint: string; id: string; last_used_at: string | null; name: string; user_id: string }
        Insert: { name: string; token_hash: string; hint: string; user_id?: string }
        Update: Record<string, never>
        Relationships: []
      }
      workspace_billing: {
        Row: {
          billing_interval: string | null
          cancel_at_period_end: boolean
          current_period_end: string | null
          plan: string
          seats: number | null
          status: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        Insert: {
          billing_interval?: string | null
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          plan?: string
          seats?: number | null
          status?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          billing_interval?: string | null
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          plan?: string
          seats?: number | null
          status?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      workspace_audit: {
        Row: {
          action: string
          actor_id: string | null
          board_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          subject: string | null
          workspace_id: string
        }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: [
          {
            foreignKeyName: "workspace_audit_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      board_baselines: {
        Row: {
          board_id: string
          column_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          ranges: NonNullable<Json>
        }
        Insert: { board_id: string; column_id: string; name: string; ranges: NonNullable<Json> }
        Update: Record<string, never>
        Relationships: []
      }
      item_recurrences: {
        Row: {
          board_id: string
          created_at: string
          created_by: string | null
          date_column: string | null
          every: number
          freq: string
          item_id: string
          last_error: string | null
          last_run_on: string | null
          next_on: string
          updated_at: string
        }
        Insert: { item_id: string; freq: string; every?: number; date_column?: string | null; next_on: string }
        Update: { freq?: string; every?: number; date_column?: string | null; next_on?: string }
        Relationships: []
      }
      item_reminders: {
        Row: {
          created_at: string
          id: string
          item_id: string
          note: string
          remind_at: string
          sent_at: string | null
          user_id: string
        }
        Insert: { item_id: string; remind_at: string; note?: string }
        Update: Record<string, never>
        Relationships: []
      }
      automations: {
        Row: {
          action: NonNullable<Json>
          board_id: string
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          last_error: string | null
          last_run_at: string | null
          run_count: number
          trigger: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: NonNullable<Json>
          board_id: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_run_at?: string | null
          run_count?: number
          trigger: NonNullable<Json>
        }
        Update: {
          action?: NonNullable<Json>
          board_id?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_run_at?: string | null
          run_count?: number
          trigger?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "automations_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      board_columns: {
        Row: {
          board_id: string
          created_at: string
          id: string
          position: number
          settings: NonNullable<Json>
          title: string
          type: string
          width: number
        }
        Insert: {
          board_id: string
          created_at?: string
          id?: string
          position?: number
          settings?: NonNullable<Json>
          title: string
          type: string
          width?: number
        }
        Update: {
          board_id?: string
          created_at?: string
          id?: string
          position?: number
          settings?: NonNullable<Json>
          title?: string
          type?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "board_columns_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
      board_forms: {
        Row: {
          board_id: string
          created_at: string
          description: string
          enabled: boolean
          fields: NonNullable<Json>
          group_id: string | null
          id: string
          name_label: string
          success_message: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          board_id: string
          created_at?: string
          description?: string
          enabled?: boolean
          fields?: NonNullable<Json>
          group_id?: string | null
          id?: string
          name_label?: string
          success_message?: string
          title?: string
          updated_at?: string
        }
        Update: {
          board_id?: string
          created_at?: string
          description?: string
          enabled?: boolean
          fields?: NonNullable<Json>
          group_id?: string | null
          id?: string
          name_label?: string
          success_message?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_forms_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: true
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_forms_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      board_guests: {
        Row: { board_id: string; can_edit: boolean; created_at: string; invited_by: string | null; user_id: string }
        Insert: { board_id: string; can_edit?: boolean; created_at?: string; invited_by?: string | null; user_id: string }
        Update: { board_id?: string; can_edit?: boolean; created_at?: string; invited_by?: string | null; user_id?: string }
        Relationships: [
          { foreignKeyName: "board_guests_board_id_fkey"; columns: ["board_id"]; isOneToOne: false; referencedRelation: "boards"; referencedColumns: ["id"] },
          { foreignKeyName: "board_guests_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      boards: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          id: string
          item_label: string
          name: string
          position: number
          private: boolean
          updated_at: string
          view_settings: NonNullable<Json>
          workspace_id: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          item_label?: string
          name: string
          position?: number
          private?: boolean
          updated_at?: string
          view_settings?: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          item_label?: string
          name?: string
          position?: number
          private?: boolean
          updated_at?: string
          view_settings?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "boards_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboards: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          position: number
          updated_at: string
          widgets: NonNullable<Json>
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          position?: number
          updated_at?: string
          widgets?: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          position?: number
          updated_at?: string
          widgets?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dashboards_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          board_id: string
          collapsed: boolean
          color: string
          created_at: string
          deleted_at: string | null
          id: string
          position: number
          title: string
        }
        Insert: {
          board_id: string
          collapsed?: boolean
          color?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          position?: number
          title: string
        }
        Update: {
          board_id?: string
          collapsed?: boolean
          color?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          position?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          board_id: string
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          deleted_at: string | null
          group_id: string
          id: string
          name: string
          parent_id: string | null
          position: number
          updated_at: string
        }
        Insert: {
          board_id: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          deleted_at?: string | null
          group_id: string
          id?: string
          name: string
          parent_id?: string | null
          position?: number
          updated_at?: string
        }
        Update: {
          board_id?: string
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          deleted_at?: string | null
          group_id?: string
          id?: string
          name?: string
          parent_id?: string | null
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "items_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "items_group_id_board_id_fkey"
            columns: ["group_id", "board_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id", "board_id"]
          },
        ]
      }
      item_activity: {
        Row: {
          actor_id: string | null
          automated: boolean
          board_id: string
          column_id: string | null
          created_at: string
          id: string
          item_id: string
          kind: string
          new_value: Json | null
          old_value: Json | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          automated?: boolean
          board_id: string
          column_id?: string | null
          created_at?: string
          id?: string
          item_id: string
          kind: string
          new_value?: Json | null
          old_value?: Json | null
        }
        Update: {
          actor_id?: string | null
          automated?: boolean
          board_id?: string
          column_id?: string | null
          created_at?: string
          id?: string
          item_id?: string
          kind?: string
          new_value?: Json | null
          old_value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "item_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_activity_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_activity_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      item_dependencies: {
        Row: { board_id: string; created_at: string; created_by: string | null; depends_on: string; item_id: string }
        Insert: { board_id: string; created_at?: string; created_by?: string | null; depends_on: string; item_id: string }
        Update: { board_id?: string; created_at?: string; created_by?: string | null; depends_on?: string; item_id?: string }
        Relationships: []
      }
      item_updates: {
        Row: {
          author_id: string | null
          board_id: string
          body: string
          created_at: string
          edited_at: string | null
          id: string
          item_id: string
        }
        Insert: {
          author_id?: string | null
          board_id: string
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          item_id: string
        }
        Update: {
          author_id?: string | null
          board_id?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_updates_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_updates_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_updates_item_id_board_id_fkey"
            columns: ["item_id", "board_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id", "board_id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          board_id: string | null
          created_at: string
          doc_id: string | null
          emailed_at: string | null
          id: string
          item_id: string | null
          kind: string
          message: string | null
          read_at: string | null
          update_id: string | null
          user_id: string
          workspace_id: string | null
        }
        Insert: {
          actor_id?: string | null
          board_id?: string | null
          created_at?: string
          emailed_at?: string | null
          id?: string
          item_id?: string | null
          kind: string
          message?: string | null
          read_at?: string | null
          update_id?: string | null
          user_id: string
          workspace_id?: string | null
        }
        Update: {
          actor_id?: string | null
          board_id?: string | null
          created_at?: string
          emailed_at?: string | null
          id?: string
          item_id?: string | null
          kind?: string
          message?: string | null
          read_at?: string | null
          update_id?: string | null
          user_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: false
            referencedRelation: "docs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "item_updates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          accent: string
          avatar_color: string
          created_at: string
          email: string | null
          email_digest: boolean
          full_name: string | null
          id: string
          onboarding_dismissed_at: string | null
          theme: string
        }
        Insert: {
          avatar_color?: string
          created_at?: string
          email?: string | null
          email_digest?: boolean
          full_name?: string | null
          id: string
        }
        Update: {
          avatar_color?: string
          created_at?: string
          email?: string | null
          email_digest?: boolean
          full_name?: string | null
          id?: string
          onboarding_dismissed_at?: string | null
          theme?: string
          accent?: string
        }
        Relationships: []
      }
      docs: {
        // state, deleted_at and deleted_by aren't readable; content goes through load_doc.
        Row: {
          content_text: string
          created_at: string
          created_by: string | null
          icon: string | null
          id: string
          position: number
          private: boolean
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: { workspace_id: string; title?: string; icon?: string | null; position?: number; private?: boolean }
        Update: { title?: string; icon?: string | null; position?: number }
        Relationships: [
          { foreignKeyName: "docs_workspace_id_fkey"; columns: ["workspace_id"]; isOneToOne: false; referencedRelation: "workspaces"; referencedColumns: ["id"] },
        ]
      }
      item_docs: {
        Row: { board_id: string; created_at: string; created_by: string | null; doc_id: string; item_id: string }
        Insert: { board_id: string; doc_id: string; item_id: string }
        Update: Record<string, never>
        Relationships: [
          { foreignKeyName: "item_docs_doc_id_fkey"; columns: ["doc_id"]; isOneToOne: false; referencedRelation: "docs"; referencedColumns: ["id"] },
          { foreignKeyName: "item_docs_item_id_fkey"; columns: ["item_id"]; isOneToOne: false; referencedRelation: "items"; referencedColumns: ["id"] },
          { foreignKeyName: "item_docs_board_id_fkey"; columns: ["board_id"]; isOneToOne: false; referencedRelation: "boards"; referencedColumns: ["id"] },
        ]
      }
      trash: {
        Row: {
          board_id: string | null
          deleted_at: string
          deleted_by: string | null
          doc_id: string | null
          group_id: string | null
          id: string
          item_ids: string[]
          kind: string
          name: string
          workspace_id: string
        }
        Insert: {
          board_id?: string | null
          deleted_at?: string
          deleted_by?: string | null
          doc_id?: string | null
          group_id?: string | null
          id?: string
          item_ids?: string[]
          kind: string
          name: string
          workspace_id: string
        }
        Update: {
          board_id?: string | null
          doc_id?: string | null
          deleted_at?: string
          deleted_by?: string | null
          group_id?: string | null
          id?: string
          item_ids?: string[]
          kind?: string
          name?: string
          workspace_id?: string
        }
        Relationships: [
          { foreignKeyName: "trash_board_id_fkey"; columns: ["board_id"]; isOneToOne: false; referencedRelation: "boards"; referencedColumns: ["id"] },
          { foreignKeyName: "trash_doc_id_fkey"; columns: ["doc_id"]; isOneToOne: false; referencedRelation: "docs"; referencedColumns: ["id"] },
          { foreignKeyName: "trash_group_id_fkey"; columns: ["group_id"]; isOneToOne: false; referencedRelation: "groups"; referencedColumns: ["id"] },
          { foreignKeyName: "trash_workspace_id_fkey"; columns: ["workspace_id"]; isOneToOne: false; referencedRelation: "workspaces"; referencedColumns: ["id"] },
        ]
      }
      webhooks: {
        Row: {
          active: boolean
          board_id: string
          created_at: string
          created_by: string | null
          events: string[]
          failures: number
          id: string
          kind: string
          secret: string
          url: string
        }
        Insert: { board_id: string; events?: string[]; kind?: string; url: string }
        Update: { active?: boolean; events?: string[]; url?: string }
        Relationships: [
          { foreignKeyName: "webhooks_board_id_fkey"; columns: ["board_id"]; isOneToOne: false; referencedRelation: "boards"; referencedColumns: ["id"] },
        ]
      }
      webhook_deliveries: {
        Row: {
          attempts: number
          board_id: string
          created_at: string
          delivered_at: string | null
          event: string
          id: string
          next_attempt_at: string
          payload: Json
          request_id: number | null
          response_body: string | null
          response_status: number | null
          sent_at: string | null
          status: string
          webhook_id: string
        }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: [
          { foreignKeyName: "webhook_deliveries_webhook_id_fkey"; columns: ["webhook_id"]; isOneToOne: false; referencedRelation: "webhooks"; referencedColumns: ["id"] },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["workspace_role"]
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tokens: {
        Row: { created_at: string; last_seen_at: string; platform: string; token: string; user_id: string }
        Insert: { platform: string; token: string; user_id?: string }
        Update: Record<string, never>
        Relationships: []
      }
      workspaces: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      account_deletion_check: { Args: Record<PropertyKey, never>; Returns: Json }
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: string[] }
      register_push_token: { Args: { p_platform: string; p_token: string }; Returns: undefined }
      transfer_workspace_ownership: { Args: { p_user: string; p_workspace: string }; Returns: undefined }
      api_board: { Args: { p_board: string; p_token: string }; Returns: Json }
      api_boards: { Args: { p_token: string }; Returns: Json }
      api_create_item: {
        Args: { p_board: string; p_group?: string; p_name: string; p_parent?: string; p_token: string; p_values?: Json }
        Returns: Json
      }
      api_item: { Args: { p_item: string; p_token: string }; Returns: Json }
      api_item_updates: { Args: { p_item: string; p_token: string }; Returns: Json }
      api_items: {
        Args: { p_board: string; p_group?: string; p_limit?: number; p_offset?: number; p_token: string; p_updated_since?: string }
        Returns: Json
      }
      api_me: { Args: { p_token: string }; Returns: Json }
      api_post_update: { Args: { p_body: string; p_item: string; p_token: string }; Returns: Json }
      api_trash_item: { Args: { p_item: string; p_token: string }; Returns: Json }
      api_update_item: {
        Args: { p_group?: string; p_item: string; p_name?: string; p_token: string; p_values?: Json }
        Returns: Json
      }
      onboarding_status: { Args: Record<PropertyKey, never>; Returns: Json }
      workspace_usage: { Args: { p_workspace: string }; Returns: Json }
      create_api_token: { Args: { p_name: string }; Returns: string }
      redeliver_webhook: { Args: { p_delivery: string }; Returns: string }
      test_webhook: { Args: { p_id: string }; Returns: string }
      board_people: {
        Args: { p_board_id: string }
        Returns: { access: string; added: boolean; avatar_color: string; email: string; full_name: string; id: string; role: string }[]
      }
      create_board: {
        Args: { p_name: string; p_workspace_id: string }
        Returns: string
      }
      create_board_from_spec: {
        Args: { p_name: string; p_spec: Json; p_workspace_id: string }
        Returns: string
      }
      delete_column: {
        Args: { p_column_id: string }
        Returns: undefined
      }
      find_user_id_by_email: { Args: { p_email: string }; Returns: string }
      digest_batch: { Args: Record<PropertyKey, never>; Returns: Json }
      duplicate_board: {
        Args: { p_board_id: string; p_with_items?: boolean }
        Returns: string
      }
      ensure_default_workspace: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_public_form: { Args: { p_form_id: string }; Returns: Json }
      mark_digest_sent: { Args: { p_ids: string[] }; Returns: undefined }
      my_work: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Tables"]["items"]["Row"][]
      }
      purge_expired_trash: { Args: Record<PropertyKey, never>; Returns: string[] }
      purge_trash: { Args: { p_id: string }; Returns: string[] }
      restore_trash: { Args: { p_id: string }; Returns: string | null }
      load_doc: { Args: { p_doc: string }; Returns: Json }
      push_doc_update: { Args: { p_doc: string; p_data: string }; Returns: number }
      compact_doc: { Args: { p_doc: string; p_state: string; p_ids: number[]; p_text: string }; Returns: undefined }
      set_doc_private: { Args: { p_doc: string; p_private: boolean }; Returns: undefined }
      trash_doc: { Args: { p_doc: string }; Returns: string }
      mention_in_doc: { Args: { p_doc: string; p_user: string }; Returns: boolean }
      comment_in_doc: { Args: { p_doc: string; p_users: string[]; p_excerpt: string }; Returns: number }
      list_doc_versions: { Args: { p_doc: string; p_before?: number }; Returns: Json }
      get_doc_version: { Args: { p_version: number }; Returns: string }
      save_doc_version: {
        Args: { p_doc: string; p_state: string; p_name?: string; p_restored_from?: number }
        Returns: Json
      }
      rename_doc_version: { Args: { p_version: number; p_name: string }; Returns: undefined }
      create_item_doc: { Args: { p_item: string }; Returns: string }
      set_board_access: { Args: { p_board: string; p_can_edit: boolean; p_user: string }; Returns: undefined }
      set_board_archived: { Args: { p_archived: boolean; p_board: string }; Returns: undefined }
      set_board_private: { Args: { p_board: string; p_private: boolean }; Returns: undefined }
      set_member_role: {
        Args: { p_role: Database["public"]["Enums"]["workspace_role"]; p_user: string; p_workspace: string }
        Returns: undefined
      }
      trash_board: { Args: { p_board: string }; Returns: string }
      trash_group: { Args: { p_group: string }; Returns: string }
      trash_items: { Args: { p_ids: string[] }; Returns: string }
      set_item_value: {
        Args: { p_column_id: string; p_item_id: string; p_value: Json }
        Returns: undefined
      }
      submit_form: {
        Args: { p_answers: Json; p_form_id: string; p_name: string }
        Returns: undefined
      }
    }
    Enums: {
      workspace_role: "owner" | "admin" | "member" | "viewer"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
