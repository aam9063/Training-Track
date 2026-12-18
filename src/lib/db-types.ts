
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activities": {
                  Row: {
                    "ai_eligible": boolean | null,"athlete_id": string,"avg_hr": number | null,"avg_pace_s_per_km": number | null,"avg_power_w": number | null,"avg_speed_mps": number | null,"cadence": number | null,"calories": number | null,"created_at": string,"distance_m": number | null,"duration_s": number | null,"elevation_gain_m": number | null,"fetched_at": string | null,"id": string,"max_hr": number | null,"name": string | null,"polyline": string | null,"provider": string,"provider_activity_id": string,"rpe": number | null,"source": string,"sport": string,"started_at": string,"training_load": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_eligible"?: never,"athlete_id": string,"avg_hr"?: number | null,"avg_pace_s_per_km"?: number | null,"avg_power_w"?: number | null,"avg_speed_mps"?: number | null,"cadence"?: number | null,"calories"?: number | null,"created_at"?: string,"distance_m"?: number | null,"duration_s"?: number | null,"elevation_gain_m"?: number | null,"fetched_at"?: string | null,"id"?: string,"max_hr"?: number | null,"name"?: string | null,"polyline"?: string | null,"provider": string,"provider_activity_id": string,"rpe"?: number | null,"source": string,"sport": string,"started_at": string,"training_load"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "ai_eligible"?: never,"athlete_id"?: string,"avg_hr"?: number | null,"avg_pace_s_per_km"?: number | null,"avg_power_w"?: number | null,"avg_speed_mps"?: number | null,"cadence"?: number | null,"calories"?: number | null,"created_at"?: string,"distance_m"?: number | null,"duration_s"?: number | null,"elevation_gain_m"?: number | null,"fetched_at"?: string | null,"id"?: string,"max_hr"?: number | null,"name"?: string | null,"polyline"?: string | null,"provider"?: string,"provider_activity_id"?: string,"rpe"?: number | null,"source"?: string,"sport"?: string,"started_at"?: string,"training_load"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activities_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"activity_streams": {
                  Row: {
                    "activity_id": string,"altitude_m": (number)[] | null,"athlete_id": string,"cadence": (number)[] | null,"created_at": string,"distance_m": (number)[] | null,"fetched_at": string | null,"heartrate": (number)[] | null,"latlng": (number)[] | null,"power_w": (number)[] | null,"time_s": (number)[] | null,"updated_at": string,"velocity_mps": (number)[] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_id": string,"altitude_m"?: (number)[] | null,"athlete_id": string,"cadence"?: (number)[] | null,"created_at"?: string,"distance_m"?: (number)[] | null,"fetched_at"?: string | null,"heartrate"?: (number)[] | null,"latlng"?: (number)[] | null,"power_w"?: (number)[] | null,"time_s"?: (number)[] | null,"updated_at"?: string,"velocity_mps"?: (number)[] | null
                  }
                  Update: {
                    "activity_id"?: string,"altitude_m"?: (number)[] | null,"athlete_id"?: string,"cadence"?: (number)[] | null,"created_at"?: string,"distance_m"?: (number)[] | null,"fetched_at"?: string | null,"heartrate"?: (number)[] | null,"latlng"?: (number)[] | null,"power_w"?: (number)[] | null,"time_s"?: (number)[] | null,"updated_at"?: string,"velocity_mps"?: (number)[] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_streams_activity_id_athlete_id_fkey"
      columns: ["activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "activity_streams_activity_id_athlete_id_fkey"
      columns: ["activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities_for_ai"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "activity_streams_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_usage": {
                  Row: {
                    "athlete_id": string,"count": number,"created_at": string,"day": string,"feature": string,"id": string,"tokens_in": number,"tokens_out": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "athlete_id": string,"count"?: number,"created_at"?: string,"day"?: string,"feature": string,"id"?: string,"tokens_in"?: number,"tokens_out"?: number,"updated_at"?: string
                  }
                  Update: {
                    "athlete_id"?: string,"count"?: number,"created_at"?: string,"day"?: string,"feature"?: string,"id"?: string,"tokens_in"?: number,"tokens_out"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"analyses": {
                  Row: {
                    "activity_id": string | null,"athlete_id": string,"created_at": string,"id": string,"kind": string,"metrics": NonNullable<Json>,"model": string | null,"narrative": string | null,"period_end": string | null,"period_start": string | null,"prompt_version": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_id"?: string | null,"athlete_id": string,"created_at"?: string,"id"?: string,"kind": string,"metrics"?: NonNullable<Json>,"model"?: string | null,"narrative"?: string | null,"period_end"?: string | null,"period_start"?: string | null,"prompt_version"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "activity_id"?: string | null,"athlete_id"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"metrics"?: NonNullable<Json>,"model"?: string | null,"narrative"?: string | null,"period_end"?: string | null,"period_start"?: string | null,"prompt_version"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "analyses_activity_id_athlete_id_fkey"
      columns: ["activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "analyses_activity_id_athlete_id_fkey"
      columns: ["activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities_for_ai"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "analyses_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"athletes": {
                  Row: {
                    "birth_date": string | null,"created_at": string,"first_name": string | null,"ftp_w": number | null,"goal_date": string | null,"goal_name": string | null,"goal_time_s": number | null,"height_cm": number | null,"hr_max": number | null,"id": string,"last_name": string | null,"locale": string,"onboarding_completed": boolean,"primary_sport": string | null,"push_subscription": Json | null,"resting_hr": number | null,"run_threshold_pace_s_per_km": number | null,"sex": string | null,"sports": (string)[],"threshold_hr": number | null,"timezone": string,"units": string,"updated_at": string,"weight_kg": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_date"?: string | null,"created_at"?: string,"first_name"?: string | null,"ftp_w"?: number | null,"goal_date"?: string | null,"goal_name"?: string | null,"goal_time_s"?: number | null,"height_cm"?: number | null,"hr_max"?: number | null,"id": string,"last_name"?: string | null,"locale"?: string,"onboarding_completed"?: boolean,"primary_sport"?: string | null,"push_subscription"?: Json | null,"resting_hr"?: number | null,"run_threshold_pace_s_per_km"?: number | null,"sex"?: string | null,"sports"?: (string)[],"threshold_hr"?: number | null,"timezone"?: string,"units"?: string,"updated_at"?: string,"weight_kg"?: number | null
                  }
                  Update: {
                    "birth_date"?: string | null,"created_at"?: string,"first_name"?: string | null,"ftp_w"?: number | null,"goal_date"?: string | null,"goal_name"?: string | null,"goal_time_s"?: number | null,"height_cm"?: number | null,"hr_max"?: number | null,"id"?: string,"last_name"?: string | null,"locale"?: string,"onboarding_completed"?: boolean,"primary_sport"?: string | null,"push_subscription"?: Json | null,"resting_hr"?: number | null,"run_threshold_pace_s_per_km"?: number | null,"sex"?: string | null,"sports"?: (string)[],"threshold_hr"?: number | null,"timezone"?: string,"units"?: string,"updated_at"?: string,"weight_kg"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"chat_messages": {
                  Row: {
                    "athlete_id": string,"content": string,"created_at": string,"id": string,"model": string | null,"role": string,"thread_id": string,"tokens_in": number | null,"tokens_out": number | null,"tool_calls": Json | null,"tool_results": Json | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "athlete_id": string,"content"?: string,"created_at"?: string,"id"?: string,"model"?: string | null,"role": string,"thread_id": string,"tokens_in"?: number | null,"tokens_out"?: number | null,"tool_calls"?: Json | null,"tool_results"?: Json | null,"updated_at"?: string
                  }
                  Update: {
                    "athlete_id"?: string,"content"?: string,"created_at"?: string,"id"?: string,"model"?: string | null,"role"?: string,"thread_id"?: string,"tokens_in"?: number | null,"tokens_out"?: number | null,"tool_calls"?: Json | null,"tool_results"?: Json | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_messages_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chat_messages_thread_id_athlete_id_fkey"
      columns: ["thread_id","athlete_id"]
isOneToOne: false
      referencedRelation: "chat_threads"
      referencedColumns: ["id","athlete_id"]
    }
                  ]
                },"chat_threads": {
                  Row: {
                    "archived_at": string | null,"athlete_id": string,"created_at": string,"id": string,"last_message_at": string | null,"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"athlete_id": string,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"athlete_id"?: string,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_threads_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"connection_secrets": {
                  Row: {
                    "access_token": string,"athlete_id": string,"connection_id": string,"created_at": string,"expires_at": string | null,"id": string,"refresh_token": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_token": string,"athlete_id": string,"connection_id": string,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"refresh_token"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "access_token"?: string,"athlete_id"?: string,"connection_id"?: string,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"refresh_token"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "connection_secrets_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "connection_secrets_connection_id_athlete_id_fkey"
      columns: ["connection_id","athlete_id"]
isOneToOne: false
      referencedRelation: "connections"
      referencedColumns: ["id","athlete_id"]
    }
                  ]
                },"connections": {
                  Row: {
                    "athlete_id": string,"created_at": string,"external_user_id": string | null,"id": string,"intervals_athlete_id": string | null,"last_sync_at": string | null,"provider": string,"scopes": (string)[],"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "athlete_id": string,"created_at"?: string,"external_user_id"?: string | null,"id"?: string,"intervals_athlete_id"?: string | null,"last_sync_at"?: string | null,"provider": string,"scopes"?: (string)[],"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "athlete_id"?: string,"created_at"?: string,"external_user_id"?: string | null,"id"?: string,"intervals_athlete_id"?: string | null,"last_sync_at"?: string | null,"provider"?: string,"scopes"?: (string)[],"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "connections_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"kb_chunks": {
                  Row: {
                    "chunk_index": number,"content": string,"created_at": string,"embedding": unknown,"embedding_model": string,"id": string,"lang": string,"session_id": string,"tokens": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_index"?: number,"content": string,"created_at"?: string,"embedding"?: unknown,"embedding_model"?: string,"id"?: string,"lang": string,"session_id": string,"tokens"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "chunk_index"?: number,"content"?: string,"created_at"?: string,"embedding"?: unknown,"embedding_model"?: string,"id"?: string,"lang"?: string,"session_id"?: string,"tokens"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "kb_chunks_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "kb_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"kb_sessions": {
                  Row: {
                    "contraindications": (string)[],"created_at": string,"cues": NonNullable<Json>,"duration_min": number | null,"equipment": (string)[],"id": string,"intensity": string | null,"is_seed": boolean,"langs": (string)[],"name_en": string | null,"name_es": string | null,"phase": string,"purpose": string,"slug": string,"sport": string,"steps": NonNullable<Json>,"summary_en": string | null,"summary_es": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contraindications"?: (string)[],"created_at"?: string,"cues"?: NonNullable<Json>,"duration_min"?: number | null,"equipment"?: (string)[],"id"?: string,"intensity"?: string | null,"is_seed"?: boolean,"langs"?: (string)[],"name_en"?: string | null,"name_es"?: string | null,"phase"?: string,"purpose": string,"slug": string,"sport": string,"steps"?: NonNullable<Json>,"summary_en"?: string | null,"summary_es"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "contraindications"?: (string)[],"created_at"?: string,"cues"?: NonNullable<Json>,"duration_min"?: number | null,"equipment"?: (string)[],"id"?: string,"intensity"?: string | null,"is_seed"?: boolean,"langs"?: (string)[],"name_en"?: string | null,"name_es"?: string | null,"phase"?: string,"purpose"?: string,"slug"?: string,"sport"?: string,"steps"?: NonNullable<Json>,"summary_en"?: string | null,"summary_es"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"planned_sessions": {
                  Row: {
                    "ai_rationale": string | null,"athlete_id": string,"completed_activity_id": string | null,"created_at": string,"duration_min": number | null,"id": string,"intensity": string | null,"intervals_event_id": string | null,"library_session_id": string | null,"plan_id": string | null,"purpose": string | null,"scheduled_date": string,"source": string,"sport": string,"status": string,"steps": NonNullable<Json>,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_rationale"?: string | null,"athlete_id": string,"completed_activity_id"?: string | null,"created_at"?: string,"duration_min"?: number | null,"id"?: string,"intensity"?: string | null,"intervals_event_id"?: string | null,"library_session_id"?: string | null,"plan_id"?: string | null,"purpose"?: string | null,"scheduled_date": string,"source"?: string,"sport": string,"status"?: string,"steps"?: NonNullable<Json>,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "ai_rationale"?: string | null,"athlete_id"?: string,"completed_activity_id"?: string | null,"created_at"?: string,"duration_min"?: number | null,"id"?: string,"intensity"?: string | null,"intervals_event_id"?: string | null,"library_session_id"?: string | null,"plan_id"?: string | null,"purpose"?: string | null,"scheduled_date"?: string,"source"?: string,"sport"?: string,"status"?: string,"steps"?: NonNullable<Json>,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_sessions_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_sessions_completed_activity_id_athlete_id_fkey"
      columns: ["completed_activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "planned_sessions_completed_activity_id_athlete_id_fkey"
      columns: ["completed_activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities_for_ai"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "planned_sessions_library_session_id_fkey"
      columns: ["library_session_id"]
isOneToOne: false
      referencedRelation: "kb_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_sessions_plan_id_athlete_id_fkey"
      columns: ["plan_id","athlete_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id","athlete_id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "ai_model": string | null,"athlete_id": string,"created_at": string,"end_date": string,"goal_date": string | null,"goal_type": string | null,"id": string,"sport": string,"start_date": string,"status": string,"summary": string | null,"title": string,"updated_at": string,"weeks": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_model"?: string | null,"athlete_id": string,"created_at"?: string,"end_date": string,"goal_date"?: string | null,"goal_type"?: string | null,"id"?: string,"sport": string,"start_date": string,"status"?: string,"summary"?: string | null,"title": string,"updated_at"?: string,"weeks"?: number | null
                  }
                  Update: {
                    "ai_model"?: string | null,"athlete_id"?: string,"created_at"?: string,"end_date"?: string,"goal_date"?: string | null,"goal_type"?: string | null,"id"?: string,"sport"?: string,"start_date"?: string,"status"?: string,"summary"?: string | null,"title"?: string,"updated_at"?: string,"weeks"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "plans_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"wellness": {
                  Row: {
                    "athlete_id": string,"created_at": string,"date": string,"hrv": number | null,"id": string,"mood": number | null,"notes": string | null,"resting_hr": number | null,"sleep_score": number | null,"sleep_secs": number | null,"soreness": number | null,"updated_at": string,"weight_kg": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "athlete_id": string,"created_at"?: string,"date": string,"hrv"?: number | null,"id"?: string,"mood"?: number | null,"notes"?: string | null,"resting_hr"?: number | null,"sleep_score"?: number | null,"sleep_secs"?: number | null,"soreness"?: number | null,"updated_at"?: string,"weight_kg"?: number | null
                  }
                  Update: {
                    "athlete_id"?: string,"created_at"?: string,"date"?: string,"hrv"?: number | null,"id"?: string,"mood"?: number | null,"notes"?: string | null,"resting_hr"?: number | null,"sleep_score"?: number | null,"sleep_secs"?: number | null,"soreness"?: number | null,"updated_at"?: string,"weight_kg"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "wellness_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "activities_for_ai": {
                  Row: {
                    "ai_eligible": boolean | null,"athlete_id": string,"avg_hr": number | null,"avg_pace_s_per_km": number | null,"avg_power_w": number | null,"avg_speed_mps": number | null,"cadence": number | null,"calories": number | null,"created_at": string,"distance_m": number | null,"duration_s": number | null,"elevation_gain_m": number | null,"id": string,"max_hr": number | null,"name": string | null,"polyline": string | null,"provider": string,"provider_activity_id": string,"source": string,"sport": string,"started_at": string,"training_load": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "ai_eligible"?: boolean | null,"athlete_id"?: string | null,"avg_hr"?: number | null,"avg_pace_s_per_km"?: number | null,"avg_power_w"?: number | null,"avg_speed_mps"?: number | null,"cadence"?: number | null,"calories"?: number | null,"created_at"?: string | null,"distance_m"?: number | null,"duration_s"?: number | null,"elevation_gain_m"?: number | null,"id"?: string | null,"max_hr"?: number | null,"name"?: string | null,"polyline"?: string | null,"provider"?: string | null,"provider_activity_id"?: string | null,"source"?: string | null,"sport"?: string | null,"started_at"?: string | null,"training_load"?: number | null,"updated_at"?: string | null
                         }
                        Update: {
                           "ai_eligible"?: boolean | null,"athlete_id"?: string | null,"avg_hr"?: number | null,"avg_pace_s_per_km"?: number | null,"avg_power_w"?: number | null,"avg_speed_mps"?: number | null,"cadence"?: number | null,"calories"?: number | null,"created_at"?: string | null,"distance_m"?: number | null,"duration_s"?: number | null,"elevation_gain_m"?: number | null,"id"?: string | null,"max_hr"?: number | null,"name"?: string | null,"polyline"?: string | null,"provider"?: string | null,"provider_activity_id"?: string | null,"source"?: string | null,"sport"?: string | null,"started_at"?: string | null,"training_load"?: number | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "activities_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"activity_streams_for_ai": {
                  Row: {
                    "activity_id": string,"altitude_m": (number)[] | null,"athlete_id": string,"cadence": (number)[] | null,"created_at": string,"distance_m": (number)[] | null,"heartrate": (number)[] | null,"latlng": (number)[] | null,"power_w": (number)[] | null,"time_s": (number)[] | null,"updated_at": string,"velocity_mps": (number)[] | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "activity_streams_activity_id_athlete_id_fkey"
      columns: ["activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "activity_streams_activity_id_athlete_id_fkey"
      columns: ["activity_id","athlete_id"]
isOneToOne: false
      referencedRelation: "activities_for_ai"
      referencedColumns: ["id","athlete_id"]
    },{
      foreignKeyName: "activity_streams_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "purge_expired_strava_cache":
{ Args: { "p_athlete_id"?: string }; Returns: Json
                           },
"search_kb_chunks":
{ Args: { "p_lang"?: string,"p_limit"?: number,"p_max_duration_min"?: number,"p_phase"?: string,"p_query"?: unknown,"p_sport"?: string,"p_text"?: string }; Returns: {
              "chunk_id": string,"content": string,"contraindications": (string)[],"cues": Json,"duration_min": number,"equipment": (string)[],"intensity": string,"name": string,"phase": string,"purpose": string,"score": number,"session_id": string,"slug": string,"sport": string,"steps": Json,"summary": string
            }[]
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
