export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      classifier_usage_daily: {
        Row: {
          cached_tokens: number
          calls: number
          completion_tokens: number
          day: string
          model: string
          prompt_tokens: number
          service_tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cached_tokens?: number
          calls?: number
          completion_tokens?: number
          day?: string
          model: string
          prompt_tokens?: number
          service_tier?: string
          updated_at?: string
        }
        Update: {
          cached_tokens?: number
          calls?: number
          completion_tokens?: number
          day?: string
          model?: string
          prompt_tokens?: number
          service_tier?: string
          updated_at?: string
        }
        Relationships: []
      }
      error_log: {
        Row: {
          context: string | null
          created_at: string
          error_message: string
          function_name: string
          id: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          context?: string | null
          created_at?: string
          error_message: string
          function_name: string
          id?: string
          severity?: string
        }
        Update: {
          context?: string | null
          created_at?: string
          error_message?: string
          function_name?: string
          id?: string
          severity?: string
        }
        Relationships: []
      }
      model_keywords: {
        Row: {
          context_words: string | null
          created_at: string
          id: string
          keyword: string
          model_id: string
          tier: string
        }
        ComputedFields: never
        Insert: {
          context_words?: string | null
          created_at?: string
          id?: string
          keyword: string
          model_id: string
          tier?: string
        }
        Update: {
          context_words?: string | null
          created_at?: string
          id?: string
          keyword?: string
          model_id?: string
          tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "model_keywords_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
        ]
      }
      model_rumors: {
        Row: {
          benefit_verified: boolean
          claim_summary: string
          claim_type: string
          codename: string | null
          created_at: string
          eta_conflicting: boolean
          eta_date: string | null
          eta_text: string | null
          first_seen_at: string | null
          has_credible_source: boolean
          id: string
          is_released: boolean
          last_seen_at: string | null
          mention_count: number
          model_slug: string
          platforms: string[]
          representative_sources: NonNullable<Json>
          rumored_benefit: string | null
          signals: string | null
          updated_at: string
          version_key: string
          version_label: string | null
        }
        ComputedFields: never
        Insert: {
          benefit_verified?: boolean
          claim_summary?: string
          claim_type?: string
          codename?: string | null
          created_at?: string
          eta_conflicting?: boolean
          eta_date?: string | null
          eta_text?: string | null
          first_seen_at?: string | null
          has_credible_source?: boolean
          id?: string
          is_released?: boolean
          last_seen_at?: string | null
          mention_count?: number
          model_slug: string
          platforms?: string[]
          representative_sources?: NonNullable<Json>
          rumored_benefit?: string | null
          signals?: string | null
          updated_at?: string
          version_key: string
          version_label?: string | null
        }
        Update: {
          benefit_verified?: boolean
          claim_summary?: string
          claim_type?: string
          codename?: string | null
          created_at?: string
          eta_conflicting?: boolean
          eta_date?: string | null
          eta_text?: string | null
          first_seen_at?: string | null
          has_credible_source?: boolean
          id?: string
          is_released?: boolean
          last_seen_at?: string | null
          mention_count?: number
          model_slug?: string
          platforms?: string[]
          representative_sources?: NonNullable<Json>
          rumored_benefit?: string | null
          signals?: string | null
          updated_at?: string
          version_key?: string
          version_label?: string | null
        }
        Relationships: []
      }
      model_versions: {
        Row: {
          label: string
          model_slug: string
          pattern: string
          released_on: string
        }
        ComputedFields: never
        Insert: {
          label: string
          model_slug: string
          pattern: string
          released_on: string
        }
        Update: {
          label?: string
          model_slug?: string
          pattern?: string
          released_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "model_versions_model_slug_fkey"
            columns: ["model_slug"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["slug"]
          },
        ]
      }
      models: {
        Row: {
          accent_color: string | null
          created_at: string
          id: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          created_at?: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          accent_color?: string | null
          created_at?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      ranking_boards: {
        Row: {
          as_of: string | null
          board: string
          fetched_at: string | null
          last_error: string | null
          readings: NonNullable<Json>
          source_version: string | null
        }
        ComputedFields: never
        Insert: {
          as_of?: string | null
          board: string
          fetched_at?: string | null
          last_error?: string | null
          readings?: NonNullable<Json>
          source_version?: string | null
        }
        Update: {
          as_of?: string | null
          board?: string
          fetched_at?: string | null
          last_error?: string | null
          readings?: NonNullable<Json>
          source_version?: string | null
        }
        Relationships: []
      }
      scheduler_tokens: {
        Row: {
          created_at: string
          id: number
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          token?: string
        }
        Update: {
          created_at?: string
          id?: number
          token?: string
        }
        Relationships: []
      }
      scraped_posts: {
        Row: {
          author_followers: number | null
          author_handle: string | null
          author_verified: boolean | null
          classification_attempts: number
          classification_status: string
          classified_at: string | null
          classifier_version: string | null
          complaint_category: string | null
          confidence: number | null
          content: string | null
          content_type: string | null
          created_at: string
          id: string
          is_backfill: boolean | null
          last_classification_error: string | null
          model_id: string
          next_classification_at: string | null
          original_language: string | null
          posted_at: string | null
          praise_category: string | null
          quoted_status_id: string | null
          rumor_checked_at: string | null
          rumor_data: Json | null
          score: number | null
          sentiment: string | null
          source: string
          source_url: string | null
          title: string | null
          topic: string | null
          topic_attempts: number | null
          topic_version: string | null
          translated_content: string | null
        }
        ComputedFields: never
        Insert: {
          author_followers?: number | null
          author_handle?: string | null
          author_verified?: boolean | null
          classification_attempts?: number
          classification_status?: string
          classified_at?: string | null
          classifier_version?: string | null
          complaint_category?: string | null
          confidence?: number | null
          content?: string | null
          content_type?: string | null
          created_at?: string
          id?: string
          is_backfill?: boolean | null
          last_classification_error?: string | null
          model_id: string
          next_classification_at?: string | null
          original_language?: string | null
          posted_at?: string | null
          praise_category?: string | null
          quoted_status_id?: string | null
          rumor_checked_at?: string | null
          rumor_data?: Json | null
          score?: number | null
          sentiment?: string | null
          source: string
          source_url?: string | null
          title?: string | null
          topic?: string | null
          topic_attempts?: number | null
          topic_version?: string | null
          translated_content?: string | null
        }
        Update: {
          author_followers?: number | null
          author_handle?: string | null
          author_verified?: boolean | null
          classification_attempts?: number
          classification_status?: string
          classified_at?: string | null
          classifier_version?: string | null
          complaint_category?: string | null
          confidence?: number | null
          content?: string | null
          content_type?: string | null
          created_at?: string
          id?: string
          is_backfill?: boolean | null
          last_classification_error?: string | null
          model_id?: string
          next_classification_at?: string | null
          original_language?: string | null
          posted_at?: string | null
          praise_category?: string | null
          quoted_status_id?: string | null
          rumor_checked_at?: string | null
          rumor_data?: Json | null
          score?: number | null
          sentiment?: string | null
          source?: string
          source_url?: string | null
          title?: string | null
          topic?: string | null
          topic_attempts?: number | null
          topic_version?: string | null
          translated_content?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scraped_posts_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
        ]
      }
      scraper_config: {
        Row: {
          created_at: string
          id: string
          key: string
          scraper: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          scraper: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          scraper?: string
          value?: string
        }
        Relationships: []
      }
      scraper_runs: {
        Row: {
          apify_items_fetched: number
          completed_at: string | null
          duplicate_conflicts: number
          errors: string[] | null
          filtered_candidates: number
          id: string
          metadata: NonNullable<Json>
          net_new_rows: number
          parent_run_id: string | null
          posts_classified: number | null
          posts_found: number | null
          run_kind: string
          source: string
          started_at: string
          status: string
          timezone: string | null
          triggered_by: string | null
          window_label: string | null
          window_local_date: string | null
        }
        ComputedFields: never
        Insert: {
          apify_items_fetched?: number
          completed_at?: string | null
          duplicate_conflicts?: number
          errors?: string[] | null
          filtered_candidates?: number
          id?: string
          metadata?: NonNullable<Json>
          net_new_rows?: number
          parent_run_id?: string | null
          posts_classified?: number | null
          posts_found?: number | null
          run_kind?: string
          source: string
          started_at?: string
          status?: string
          timezone?: string | null
          triggered_by?: string | null
          window_label?: string | null
          window_local_date?: string | null
        }
        Update: {
          apify_items_fetched?: number
          completed_at?: string | null
          duplicate_conflicts?: number
          errors?: string[] | null
          filtered_candidates?: number
          id?: string
          metadata?: NonNullable<Json>
          net_new_rows?: number
          parent_run_id?: string | null
          posts_classified?: number | null
          posts_found?: number | null
          run_kind?: string
          source?: string
          started_at?: string
          status?: string
          timezone?: string | null
          triggered_by?: string | null
          window_label?: string | null
          window_local_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scraper_runs_parent_run_id_fkey"
            columns: ["parent_run_id"]
            isOneToOne: false
            referencedRelation: "scraper_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      service_locks: {
        Row: {
          lock_key: string
          locked_until: string
          owner: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          lock_key: string
          locked_until: string
          owner: string
          updated_at?: string
        }
        Update: {
          lock_key?: string
          locked_until?: string
          owner?: string
          updated_at?: string
        }
        Relationships: []
      }
      vendor_incidents: {
        Row: {
          external_id: string
          first_seen_at: string
          last_seen_at: string
          severity: string
          summary: string | null
          title: string
          updated_at: string
          url: string | null
          vendor: string
        }
        ComputedFields: never
        Insert: {
          external_id: string
          first_seen_at?: string
          last_seen_at?: string
          severity: string
          summary?: string | null
          title: string
          updated_at: string
          url?: string | null
          vendor: string
        }
        Update: {
          external_id?: string
          first_seen_at?: string
          last_seen_at?: string
          severity?: string
          summary?: string | null
          title?: string
          updated_at?: string
          url?: string | null
          vendor?: string
        }
        Relationships: []
      }
      vendor_status_snapshots: {
        Row: {
          events_seen: number | null
          processed_at: string | null
          request_id: number
          requested_at: string
          status_code: number | null
          vendor: string
        }
        ComputedFields: never
        Insert: {
          events_seen?: number | null
          processed_at?: string | null
          request_id: number
          requested_at?: string
          status_code?: number | null
          vendor: string
        }
        Update: {
          events_seen?: number | null
          processed_at?: string | null
          request_id?: number
          requested_at?: string
          status_code?: number | null
          vendor?: string
        }
        Relationships: []
      }
      version_sentiment: {
        Row: {
          computed_at: string
          model_slug: string
          negative: number
          positive: number
          posts: number
          released_on: string
          since: string
          version_label: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          model_slug: string
          negative: number
          positive: number
          posts: number
          released_on: string
          since: string
          version_label: string
        }
        Update: {
          computed_at?: string
          model_slug?: string
          negative?: number
          positive?: number
          posts?: number
          released_on?: string
          since?: string
          version_label?: string
        }
        Relationships: []
      }
      vibes_scores: {
        Row: {
          carried_from_period_start: string | null
          classification_coverage: number
          created_at: string
          eligible_posts: number | null
          failed_posts: number
          id: string
          input_max_created_at: string | null
          input_max_posted_at: string | null
          measurement_period_start: string | null
          model_id: string
          negative_count: number | null
          neutral_count: number | null
          period: string
          period_start: string
          pooled_score: number | null
          positive_count: number | null
          queued_posts: number
          score: number
          score_basis_status: string
          score_computed_at: string
          score_confidence: string
          top_complaint: string | null
          total_posts: number | null
          unclassified_posts: number
        }
        ComputedFields: never
        Insert: {
          carried_from_period_start?: string | null
          classification_coverage?: number
          created_at?: string
          eligible_posts?: number | null
          failed_posts?: number
          id?: string
          input_max_created_at?: string | null
          input_max_posted_at?: string | null
          measurement_period_start?: string | null
          model_id: string
          negative_count?: number | null
          neutral_count?: number | null
          period: string
          period_start: string
          pooled_score?: number | null
          positive_count?: number | null
          queued_posts?: number
          score: number
          score_basis_status?: string
          score_computed_at?: string
          score_confidence?: string
          top_complaint?: string | null
          total_posts?: number | null
          unclassified_posts?: number
        }
        Update: {
          carried_from_period_start?: string | null
          classification_coverage?: number
          created_at?: string
          eligible_posts?: number | null
          failed_posts?: number
          id?: string
          input_max_created_at?: string | null
          input_max_posted_at?: string | null
          measurement_period_start?: string | null
          model_id?: string
          negative_count?: number | null
          neutral_count?: number | null
          period?: string
          period_start?: string
          pooled_score?: number | null
          positive_count?: number | null
          queued_posts?: number
          score?: number
          score_basis_status?: string
          score_computed_at?: string
          score_confidence?: string
          top_complaint?: string | null
          total_posts?: number | null
          unclassified_posts?: number
        }
        Relationships: [
          {
            foreignKeyName: "vibes_scores_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_classification_queue_health: {
        Args: Record<PropertyKey, never>
        Returns: {
          failed: number
          next_attempt_at: string
          oldest_queued_at: string
          queued: number
          retrying: number
        }[]
      }
      get_complaint_breakdown: {
        Args: { p_model_id: string }
        Returns: {
          category: string
          count: number
        }[]
      }
      get_critical_alerts: {
        Args: { hours_back?: number }
        Returns: {
          context: string
          created_at: string
          error_message: string
          function_name: string
          id: string
        }[]
      }
      get_landing_vibes: {
        Args: Record<PropertyKey, never>
        Returns: {
          accent_color: string
          carried_from_period_start: string
          classification_coverage: number
          eligible_posts: number
          failed_classifications: number
          failed_posts: number
          is_stale: boolean
          last_updated: string
          latest_measurement_period_start: string
          latest_post_ingested_at: string
          latest_post_posted_at: string
          latest_score: number
          latest_score_eligible_posts: number
          latest_score_total_posts: number
          measurement_period_start: string
          model_id: string
          model_name: string
          model_slug: string
          pending_classifications: number
          previous_score: number
          queued_posts: number
          recent_posts_7d: number
          score_basis_status: string
          score_computed_at: string
          score_confidence: string
          score_period_end: string
          score_period_start: string
          top_complaint: string
          total_posts: number
          unclassified_posts: number
        }[]
      }
      get_leaker_candidates: {
        Args: { p_handles: string[]; p_limit?: number }
        Returns: {
          author_followers: number
          author_handle: string
          author_verified: boolean
          content: string
          id: string
          posted_at: string
          quoted_status_id: string
          score: number
          source: string
          source_url: string
          title: string
        }[]
      }
      get_noisy_authors: {
        Args: { p_days?: number; p_min_posts?: number; p_source: string }
        Returns: {
          author_handle: string
        }[]
      }
      get_public_failed_classification_summary: {
        Args: { days_back?: number }
        Returns: {
          count: number
          error_group: string
          model_slugs: string[]
          oldest_failed_at: string
        }[]
      }
      get_public_model_by_slug: {
        Args: { p_slug: string }
        Returns: {
          accent_color: string
          id: string
          name: string
          slug: string
        }[]
      }
      get_public_model_posts: {
        Args: { p_limit?: number; p_model_id: string; p_since: string }
        Returns: {
          complaint_category: string
          content: string
          id: string
          model_id: string
          original_language: string
          posted_at: string
          sentiment: string
          source: string
          source_url: string
          title: string
          topic: string
          translated_content: string
        }[]
      }
      get_public_ranking_boards: {
        Args: Record<PropertyKey, never>
        Returns: {
          as_of: string
          board: string
          fetched_at: string
          readings: Json
        }[]
      }
      get_public_recent_chatter: {
        Args: { page_cursor?: string; page_size?: number }
        Returns: {
          accent_color: string
          content: string
          id: string
          model_id: string
          model_name: string
          model_slug: string
          original_language: string
          posted_at: string
          sentiment: string
          source: string
          source_url: string
          title: string
          topic: string
          translated_content: string
        }[]
      }
      get_public_rumors: {
        Args: Record<PropertyKey, never>
        Returns: {
          benefit_verified: boolean
          claim_summary: string
          claim_type: string
          codename: string
          eta_conflicting: boolean
          eta_date: string
          eta_text: string
          first_seen_at: string
          has_credible_source: boolean
          last_seen_at: string
          mention_count: number
          model_slug: string
          platform_count: number
          representative_sources: Json
          rumored_benefit: string
          signals: string
          version_label: string
        }[]
      }
      get_public_score_anomaly_inputs: {
        Args: { lookback_days?: number; recent_days?: number }
        Returns: {
          accent_color: string
          classification_coverage: number
          eligible_posts: number
          model_id: string
          model_name: string
          model_slug: string
          period_start: string
          score: number
          score_basis_status: string
          top_complaint: string
          total_posts: number
        }[]
      }
      get_public_topic_breakdown: {
        Args: { p_days?: number }
        Returns: {
          model_slug: string
          posts: number
          sentiment: string
          topic: string
          total_posts: number
          untagged_posts: number
        }[]
      }
      get_public_vendor_incidents: {
        Args: { p_since: string; p_until?: string; p_vendor: string }
        Returns: {
          external_id: string
          severity: string
          summary: string
          title: string
          updated_at: string
          url: string
        }[]
      }
      get_public_version_sentiment: {
        Args: Record<PropertyKey, never>
        Returns: {
          model_slug: string
          negative: number
          positive: number
          posts: number
          released_on: string
          since: string
          version_label: string
        }[]
      }
      get_public_vibes_history: {
        Args: {
          p_limit?: number
          p_model_id: string
          p_period: string
          p_since: string
          p_until?: string
        }
        Returns: {
          classification_coverage: number
          eligible_posts: number
          failed_posts: number
          model_id: string
          period_start: string
          queued_posts: number
          score: number
          score_basis_status: string
          total_posts: number
        }[]
      }
      get_public_vibes_sparkline: {
        Args: { days_back?: number }
        Returns: {
          classification_coverage: number
          eligible_posts: number
          model_id: string
          period_start: string
          score: number
          score_basis_status: string
          total_posts: number
        }[]
      }
      get_recent_errors: {
        Args: { hours_back?: number }
        Returns: {
          context: string
          error_count: number
          function_name: string
          last_seen: string
          sample_message: string
        }[]
      }
      get_rumor_candidates: {
        Args: { p_limit?: number }
        Returns: {
          author_followers: number
          author_handle: string
          author_verified: boolean
          content: string
          id: string
          posted_at: string
          quoted_status_id: string
          score: number
          source: string
          source_url: string
          title: string
        }[]
      }
      get_scraper_monitor_runs: {
        Args: { limit_count?: number }
        Returns: {
          apify_items_fetched: number
          completed_at: string
          duplicate_conflicts: number
          duration_seconds: number
          errors: string[]
          filtered_candidates: number
          id: string
          metadata: Json
          net_new_rows: number
          parent_run_id: string
          posts_classified: number
          posts_found: number
          run_kind: string
          source: string
          started_at: string
          status: string
          timezone: string
          triggered_by: string
          window_label: string
          window_local_date: string
        }[]
      }
      get_source_breakdown: {
        Args: { p_model_id: string }
        Returns: {
          count: number
          source: string
        }[]
      }
      get_trending_complaints: {
        Args: Record<PropertyKey, never>
        Returns: {
          accent_color: string
          category: string
          last_week: number
          model_id: string
          model_name: string
          model_slug: string
          pct_change: number
          this_week: number
        }[]
      }
      ingest_vendor_status_snapshots: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      normalize_public_complaint_category: {
        Args: { p_category: string }
        Returns: string
      }
      record_classifier_usage: {
        Args: {
          p_cached_tokens: number
          p_calls: number
          p_completion_tokens: number
          p_model: string
          p_prompt_tokens: number
          p_service_tier: string
        }
        Returns: undefined
      }
      refresh_version_sentiment: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      release_service_lock: {
        Args: { p_lock_key: string; p_owner: string }
        Returns: undefined
      }
      safe_public_url: { Args: { url: string }; Returns: string }
      try_claim_service_lock: {
        Args: { p_lock_key: string; p_owner: string; p_ttl_seconds?: number }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
