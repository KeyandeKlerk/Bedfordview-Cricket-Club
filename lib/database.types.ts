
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
            "articles": {
                  Row: {
                    "author_id": string | null,"category": string,"content_html": string,"cover_image_alt": string | null,"cover_image_path": string | null,"created_at": string,"excerpt": string | null,"id": string,"match_id": string | null,"meta_description": string | null,"published_at": string | null,"slug": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"category"?: string,"content_html"?: string,"cover_image_alt"?: string | null,"cover_image_path"?: string | null,"created_at"?: string,"excerpt"?: string | null,"id"?: string,"match_id"?: string | null,"meta_description"?: string | null,"published_at"?: string | null,"slug": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"category"?: string,"content_html"?: string,"cover_image_alt"?: string | null,"cover_image_path"?: string | null,"created_at"?: string,"excerpt"?: string | null,"id"?: string,"match_id"?: string | null,"meta_description"?: string | null,"published_at"?: string | null,"slug"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "articles_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "articles_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"availability_windows": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deadline": string,"ends_on": string,"id": string,"season_id": string,"starts_on": string,"team_ids": (string)[] | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deadline": string,"ends_on": string,"id"?: string,"season_id": string,"starts_on": string,"team_ids"?: (string)[] | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deadline"?: string,"ends_on"?: string,"id"?: string,"season_id"?: string,"starts_on"?: string,"team_ids"?: (string)[] | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_windows_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"ball_events": {
                  Row: {
                    "ball_in_over": number,"batter_id": string,"bowler_id": string,"bowling_type": string | null,"commentary": string | null,"created_at": string,"decision_quality": string | null,"dismissal_type": Database["public"]['Enums']["dismissal_type"] | null,"dismissed_player_id": string | null,"execution_quality": string | null,"extras_runs": number,"extras_type": Database["public"]['Enums']["extras_type"] | null,"fielder_id": string | null,"fielder_substitute_name": string | null,"fielder2_id": string | null,"fielder2_substitute_name": string | null,"id": string,"innings_id": string,"is_boundary_four": boolean,"is_boundary_six": boolean,"is_non_delivery": boolean,"match_id": string,"noball_runs_type": string | null,"non_striker_id": string,"over_number": number,"penalty_reason": string | null,"penalty_to_fielding": boolean,"pitch_length": string | null,"pitch_line": string | null,"runs_off_bat": number,"sequence_number": number,"shot_type": string | null,"wagon_x": number | null,"wagon_y": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ball_in_over": number,"batter_id": string,"bowler_id": string,"bowling_type"?: string | null,"commentary"?: string | null,"created_at"?: string,"decision_quality"?: string | null,"dismissal_type"?: Database["public"]['Enums']["dismissal_type"] | null,"dismissed_player_id"?: string | null,"execution_quality"?: string | null,"extras_runs"?: number,"extras_type"?: Database["public"]['Enums']["extras_type"] | null,"fielder_id"?: string | null,"fielder_substitute_name"?: string | null,"fielder2_id"?: string | null,"fielder2_substitute_name"?: string | null,"id"?: string,"innings_id": string,"is_boundary_four"?: boolean,"is_boundary_six"?: boolean,"is_non_delivery"?: boolean,"match_id": string,"noball_runs_type"?: string | null,"non_striker_id": string,"over_number": number,"penalty_reason"?: string | null,"penalty_to_fielding"?: boolean,"pitch_length"?: string | null,"pitch_line"?: string | null,"runs_off_bat"?: number,"sequence_number": number,"shot_type"?: string | null,"wagon_x"?: number | null,"wagon_y"?: number | null
                  }
                  Update: {
                    "ball_in_over"?: number,"batter_id"?: string,"bowler_id"?: string,"bowling_type"?: string | null,"commentary"?: string | null,"created_at"?: string,"decision_quality"?: string | null,"dismissal_type"?: Database["public"]['Enums']["dismissal_type"] | null,"dismissed_player_id"?: string | null,"execution_quality"?: string | null,"extras_runs"?: number,"extras_type"?: Database["public"]['Enums']["extras_type"] | null,"fielder_id"?: string | null,"fielder_substitute_name"?: string | null,"fielder2_id"?: string | null,"fielder2_substitute_name"?: string | null,"id"?: string,"innings_id"?: string,"is_boundary_four"?: boolean,"is_boundary_six"?: boolean,"is_non_delivery"?: boolean,"match_id"?: string,"noball_runs_type"?: string | null,"non_striker_id"?: string,"over_number"?: number,"penalty_reason"?: string | null,"penalty_to_fielding"?: boolean,"pitch_length"?: string | null,"pitch_line"?: string | null,"runs_off_bat"?: number,"sequence_number"?: number,"shot_type"?: string | null,"wagon_x"?: number | null,"wagon_y"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ball_events_batter_id_fkey"
      columns: ["batter_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ball_events_bowler_id_fkey"
      columns: ["bowler_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ball_events_dismissed_player_id_fkey"
      columns: ["dismissed_player_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ball_events_fielder_id_fkey"
      columns: ["fielder_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ball_events_fielder2_id_fkey"
      columns: ["fielder2_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ball_events_innings_match_fk"
      columns: ["innings_id","match_id"]
isOneToOne: false
      referencedRelation: "innings"
      referencedColumns: ["id","match_id"]
    },{
      foreignKeyName: "ball_events_innings_match_fk"
      columns: ["innings_id","match_id"]
isOneToOne: false
      referencedRelation: "live_match_state"
      referencedColumns: ["innings_id","match_id"]
    },{
      foreignKeyName: "ball_events_non_striker_id_fkey"
      columns: ["non_striker_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    }
                  ]
                },"club_entitlements": {
                  Row: {
                    "billing_status": string,"features": NonNullable<Json>,"grace_ends_at": string | null,"id": boolean,"is_demo": boolean,"plan": string,"trial_ends_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_status"?: string,"features"?: NonNullable<Json>,"grace_ends_at"?: string | null,"id"?: boolean,"is_demo"?: boolean,"plan"?: string,"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "billing_status"?: string,"features"?: NonNullable<Json>,"grace_ends_at"?: string | null,"id"?: boolean,"is_demo"?: boolean,"plan"?: string,"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"club_settings": {
                  Row: {
                    "address": string | null,"age_bands": NonNullable<Json>,"age_cutoff_day": number,"age_cutoff_month": number,"audit_retention_years": NonNullable<Json>,"bank_account_name": string | null,"bank_account_number": string | null,"bank_branch_code": string | null,"bank_name": string | null,"client_type": string,"contact_email": string | null,"currency": string,"default_scoring_mode": string,"default_xi_size": number,"favicon_url": string | null,"id": boolean,"junior_display": string,"limit_coaches_to_teams": boolean,"logo_url": string | null,"name": string,"order_ref_prefix": string,"primary_colour": string,"require_admin_mfa": boolean,"require_membership_for_selection": boolean,"require_safeguarding_for_junior_coaching": boolean,"safeguarding_required_types": (string)[],"secondary_colour": string,"short_name": string,"social_links": NonNullable<Json>,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"age_bands"?: NonNullable<Json>,"age_cutoff_day"?: number,"age_cutoff_month"?: number,"audit_retention_years"?: NonNullable<Json>,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_branch_code"?: string | null,"bank_name"?: string | null,"client_type"?: string,"contact_email"?: string | null,"currency"?: string,"default_scoring_mode"?: string,"default_xi_size"?: number,"favicon_url"?: string | null,"id"?: boolean,"junior_display"?: string,"limit_coaches_to_teams"?: boolean,"logo_url"?: string | null,"name"?: string,"order_ref_prefix"?: string,"primary_colour"?: string,"require_admin_mfa"?: boolean,"require_membership_for_selection"?: boolean,"require_safeguarding_for_junior_coaching"?: boolean,"safeguarding_required_types"?: (string)[],"secondary_colour"?: string,"short_name"?: string,"social_links"?: NonNullable<Json>,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"age_bands"?: NonNullable<Json>,"age_cutoff_day"?: number,"age_cutoff_month"?: number,"audit_retention_years"?: NonNullable<Json>,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"bank_branch_code"?: string | null,"bank_name"?: string | null,"client_type"?: string,"contact_email"?: string | null,"currency"?: string,"default_scoring_mode"?: string,"default_xi_size"?: number,"favicon_url"?: string | null,"id"?: boolean,"junior_display"?: string,"limit_coaches_to_teams"?: boolean,"logo_url"?: string | null,"name"?: string,"order_ref_prefix"?: string,"primary_colour"?: string,"require_admin_mfa"?: boolean,"require_membership_for_selection"?: boolean,"require_safeguarding_for_junior_coaching"?: boolean,"safeguarding_required_types"?: (string)[],"secondary_colour"?: string,"short_name"?: string,"social_links"?: NonNullable<Json>,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"competitions": {
                  Row: {
                    "age_group": string | null,"category": string,"created_at": string,"free_hit_on_no_ball": boolean,"id": string,"is_active": boolean,"last_man_stands": boolean,"match_format": Database["public"]['Enums']["match_format"],"max_overs_per_bowler": number | null,"name": string,"overs_per_innings": number,"season_id": string,"type": Database["public"]['Enums']["competition_type"],"updated_at": string,"xi_size": number
                  }
                  ComputedFields: never
                  Insert: {
                    "age_group"?: string | null,"category"?: string,"created_at"?: string,"free_hit_on_no_ball"?: boolean,"id"?: string,"is_active"?: boolean,"last_man_stands"?: boolean,"match_format"?: Database["public"]['Enums']["match_format"],"max_overs_per_bowler"?: number | null,"name": string,"overs_per_innings"?: number,"season_id": string,"type"?: Database["public"]['Enums']["competition_type"],"updated_at"?: string,"xi_size"?: number
                  }
                  Update: {
                    "age_group"?: string | null,"category"?: string,"created_at"?: string,"free_hit_on_no_ball"?: boolean,"id"?: string,"is_active"?: boolean,"last_man_stands"?: boolean,"match_format"?: Database["public"]['Enums']["match_format"],"max_overs_per_bowler"?: number | null,"name"?: string,"overs_per_innings"?: number,"season_id"?: string,"type"?: Database["public"]['Enums']["competition_type"],"updated_at"?: string,"xi_size"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "competitions_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"consents": {
                  Row: {
                    "given_at": string,"given_by_user_id": string | null,"id": string,"kind": string,"subject_player_id": string,"version": string,"withdrawn_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "given_at"?: string,"given_by_user_id"?: string | null,"id"?: string,"kind": string,"subject_player_id": string,"version": string,"withdrawn_at"?: string | null
                  }
                  Update: {
                    "given_at"?: string,"given_by_user_id"?: string | null,"id"?: string,"kind"?: string,"subject_player_id"?: string,"version"?: string,"withdrawn_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consents_subject_player_id_fkey"
      columns: ["subject_player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "consents_subject_player_id_fkey"
      columns: ["subject_player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "consents_subject_player_id_fkey"
      columns: ["subject_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consents_subject_player_id_fkey"
      columns: ["subject_player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"enquiries": {
                  Row: {
                    "created_at": string,"email": string,"handled_by": string | null,"id": string,"message": string,"name": string,"phone": string | null,"status": string,"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"handled_by"?: string | null,"id"?: string,"message": string,"name": string,"phone"?: string | null,"status"?: string,"subject"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"handled_by"?: string | null,"id"?: string,"message"?: string,"name"?: string,"phone"?: string | null,"status"?: string,"subject"?: string
                  }
                  Relationships: [
                    
                  ]
                },"gallery_albums": {
                  Row: {
                    "created_at": string,"description": string | null,"event_date": string,"id": string,"is_published": boolean,"match_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"event_date"?: string,"id"?: string,"is_published"?: boolean,"match_id"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"event_date"?: string,"id"?: string,"is_published"?: boolean,"match_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gallery_albums_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "gallery_albums_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"gallery_photo_players": {
                  Row: {
                    "photo_id": string,"player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "photo_id": string,"player_id": string
                  }
                  Update: {
                    "photo_id"?: string,"player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gallery_photo_players_photo_id_fkey"
      columns: ["photo_id"]
isOneToOne: false
      referencedRelation: "gallery_photos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gallery_photo_players_photo_id_fkey"
      columns: ["photo_id"]
isOneToOne: false
      referencedRelation: "public_gallery_photos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"gallery_photos": {
                  Row: {
                    "album_id": string,"alt_text": string,"caption": string | null,"created_at": string,"height": number,"id": string,"is_published": boolean,"sort_order": number,"updated_at": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "album_id": string,"alt_text": string,"caption"?: string | null,"created_at"?: string,"height": number,"id"?: string,"is_published"?: boolean,"sort_order"?: number,"updated_at"?: string,"width": number
                  }
                  Update: {
                    "album_id"?: string,"alt_text"?: string,"caption"?: string | null,"created_at"?: string,"height"?: number,"id"?: string,"is_published"?: boolean,"sort_order"?: number,"updated_at"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "gallery_photos_album_id_fkey"
      columns: ["album_id"]
isOneToOne: false
      referencedRelation: "gallery_albums"
      referencedColumns: ["id"]
    }
                  ]
                },"grounds": {
                  Row: {
                    "capacity": number | null,"created_at": string,"id": string,"location": string | null,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity"?: number | null,"created_at"?: string,"id"?: string,"location"?: string | null,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "capacity"?: number | null,"created_at"?: string,"id"?: string,"location"?: string | null,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"guardian_invites": {
                  Row: {
                    "declined_at": string | null,"emailed_at": string | null,"invited_at": string,"invited_by": string | null,"invitee_email": string,"player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "declined_at"?: string | null,"emailed_at"?: string | null,"invited_at"?: string,"invited_by"?: string | null,"invitee_email": string,"player_id": string
                  }
                  Update: {
                    "declined_at"?: string | null,"emailed_at"?: string | null,"invited_at"?: string,"invited_by"?: string | null,"invitee_email"?: string,"player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "guardian_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "guardian_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "guardian_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guardian_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"innings": {
                  Row: {
                    "batting_side": Database["public"]['Enums']["team_side"],"bonus_runs": number,"created_at": string,"end_reason": string | null,"id": string,"innings_number": number,"is_dls": boolean,"match_id": string,"opening_bowler_id": string | null,"opening_non_striker_id": string | null,"opening_striker_id": string | null,"status": Database["public"]['Enums']["innings_status"],"target": number | null,"total_overs_override": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batting_side": Database["public"]['Enums']["team_side"],"bonus_runs"?: number,"created_at"?: string,"end_reason"?: string | null,"id"?: string,"innings_number": number,"is_dls"?: boolean,"match_id": string,"opening_bowler_id"?: string | null,"opening_non_striker_id"?: string | null,"opening_striker_id"?: string | null,"status"?: Database["public"]['Enums']["innings_status"],"target"?: number | null,"total_overs_override"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "batting_side"?: Database["public"]['Enums']["team_side"],"bonus_runs"?: number,"created_at"?: string,"end_reason"?: string | null,"id"?: string,"innings_number"?: number,"is_dls"?: boolean,"match_id"?: string,"opening_bowler_id"?: string | null,"opening_non_striker_id"?: string | null,"opening_striker_id"?: string | null,"status"?: Database["public"]['Enums']["innings_status"],"target"?: number | null,"total_overs_override"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "innings_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "innings_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "innings_opening_bowler_id_fkey"
      columns: ["opening_bowler_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "innings_opening_non_striker_id_fkey"
      columns: ["opening_non_striker_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "innings_opening_striker_id_fkey"
      columns: ["opening_striker_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    }
                  ]
                },"match_players": {
                  Row: {
                    "actual_batting_position": number | null,"batting_order": number | null,"created_at": string,"display_name": string | null,"id": string,"is_captain": boolean,"is_keeper": boolean,"is_substitute": boolean,"match_id": string,"opposition_player_id": string | null,"player_id": string | null,"side": Database["public"]['Enums']["team_side"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_batting_position"?: number | null,"batting_order"?: number | null,"created_at"?: string,"display_name"?: string | null,"id"?: string,"is_captain"?: boolean,"is_keeper"?: boolean,"is_substitute"?: boolean,"match_id": string,"opposition_player_id"?: string | null,"player_id"?: string | null,"side": Database["public"]['Enums']["team_side"]
                  }
                  Update: {
                    "actual_batting_position"?: number | null,"batting_order"?: number | null,"created_at"?: string,"display_name"?: string | null,"id"?: string,"is_captain"?: boolean,"is_keeper"?: boolean,"is_substitute"?: boolean,"match_id"?: string,"opposition_player_id"?: string | null,"player_id"?: string | null,"side"?: Database["public"]['Enums']["team_side"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_players_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "match_players_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_players_opposition_player_id_fkey"
      columns: ["opposition_player_id"]
isOneToOne: false
      referencedRelation: "opposition_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "match_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "match_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"matches": {
                  Row: {
                    "availability_window_id": string | null,"competition_id": string | null,"created_at": string,"created_by": string | null,"free_hit_on_no_ball": boolean,"ground_id": string | null,"id": string,"last_man_stands": boolean,"margin_runs": number | null,"margin_wickets": number | null,"match_date": string,"match_format": Database["public"]['Enums']["match_format"],"max_overs_per_bowler": number | null,"opponent_id": string,"our_score": string | null,"our_team_side": Database["public"]['Enums']["team_side"],"overs_per_innings": number,"result_text": string | null,"result_type": Database["public"]['Enums']["match_result_type"] | null,"scoring_mode": string,"season_id": string,"status": Database["public"]['Enums']["match_status"],"team_id": string,"their_score": string | null,"toss_decision": Database["public"]['Enums']["toss_decision"] | null,"toss_won_by": Database["public"]['Enums']["team_side"] | null,"updated_at": string,"winning_side": Database["public"]['Enums']["team_side"] | null,"xi_size": number
                  }
                  ComputedFields: never
                  Insert: {
                    "availability_window_id"?: string | null,"competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"free_hit_on_no_ball": boolean,"ground_id"?: string | null,"id"?: string,"last_man_stands": boolean,"margin_runs"?: number | null,"margin_wickets"?: number | null,"match_date": string,"match_format": Database["public"]['Enums']["match_format"],"max_overs_per_bowler"?: number | null,"opponent_id": string,"our_score"?: string | null,"our_team_side"?: Database["public"]['Enums']["team_side"],"overs_per_innings": number,"result_text"?: string | null,"result_type"?: Database["public"]['Enums']["match_result_type"] | null,"scoring_mode": string,"season_id": string,"status"?: Database["public"]['Enums']["match_status"],"team_id": string,"their_score"?: string | null,"toss_decision"?: Database["public"]['Enums']["toss_decision"] | null,"toss_won_by"?: Database["public"]['Enums']["team_side"] | null,"updated_at"?: string,"winning_side"?: Database["public"]['Enums']["team_side"] | null,"xi_size": number
                  }
                  Update: {
                    "availability_window_id"?: string | null,"competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"free_hit_on_no_ball"?: boolean,"ground_id"?: string | null,"id"?: string,"last_man_stands"?: boolean,"margin_runs"?: number | null,"margin_wickets"?: number | null,"match_date"?: string,"match_format"?: Database["public"]['Enums']["match_format"],"max_overs_per_bowler"?: number | null,"opponent_id"?: string,"our_score"?: string | null,"our_team_side"?: Database["public"]['Enums']["team_side"],"overs_per_innings"?: number,"result_text"?: string | null,"result_type"?: Database["public"]['Enums']["match_result_type"] | null,"scoring_mode"?: string,"season_id"?: string,"status"?: Database["public"]['Enums']["match_status"],"team_id"?: string,"their_score"?: string | null,"toss_decision"?: Database["public"]['Enums']["toss_decision"] | null,"toss_won_by"?: Database["public"]['Enums']["team_side"] | null,"updated_at"?: string,"winning_side"?: Database["public"]['Enums']["team_side"] | null,"xi_size"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "matches_availability_window_id_fkey"
      columns: ["availability_window_id"]
isOneToOne: false
      referencedRelation: "availability_windows"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_availability_window_id_fkey"
      columns: ["availability_window_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["window_id"]
    },{
      foreignKeyName: "matches_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_ground_id_fkey"
      columns: ["ground_id"]
isOneToOne: false
      referencedRelation: "grounds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_opponent_id_fkey"
      columns: ["opponent_id"]
isOneToOne: false
      referencedRelation: "opponents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"id": string,"order_id": string | null,"player_id": string,"renews_membership_id": string | null,"status": string,"tier": string,"updated_at": string,"user_id": string | null,"valid_from": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"order_id"?: string | null,"player_id": string,"renews_membership_id"?: string | null,"status"?: string,"tier": string,"updated_at"?: string,"user_id"?: string | null,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"order_id"?: string | null,"player_id"?: string,"renews_membership_id"?: string | null,"status"?: string,"tier"?: string,"updated_at"?: string,"user_id"?: string | null,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "memberships_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "memberships_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "memberships_renews_membership_id_fkey"
      columns: ["renews_membership_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_settings": {
                  Row: {
                    "email_notifications": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "email_notifications"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "email_notifications"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"created_at": string,"data": NonNullable<Json>,"id": string,"idempotency_key": string,"read_at": string | null,"title": string,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: string,"idempotency_key": string,"read_at"?: string | null,"title": string,"type": string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: string,"idempotency_key"?: string,"read_at"?: string | null,"title"?: string,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"opponents": {
                  Row: {
                    "aliases": (string)[],"canonical_name": string,"created_at": string,"id": string,"short_name": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aliases"?: (string)[],"canonical_name": string,"created_at"?: string,"id"?: string,"short_name"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "aliases"?: (string)[],"canonical_name"?: string,"created_at"?: string,"id"?: string,"short_name"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"opposition_players": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"first_match_id": string | null,"first_name": string,"id": string,"last_name": string,"name": string | null,"opponent_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"first_match_id"?: string | null,"first_name": string,"id"?: string,"last_name": string,"name"?: never,"opponent_id": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"first_match_id"?: string | null,"first_name"?: string,"id"?: string,"last_name"?: string,"name"?: never,"opponent_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "opposition_players_first_match_id_fkey"
      columns: ["first_match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "opposition_players_first_match_id_fkey"
      columns: ["first_match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "opposition_players_opponent_id_fkey"
      columns: ["opponent_id"]
isOneToOne: false
      referencedRelation: "opponents"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "id": string,"membership_tier": string | null,"order_id": string,"product_id": string,"qty": number,"size": string | null,"unit_price_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"membership_tier"?: string | null,"order_id": string,"product_id": string,"qty": number,"size"?: string | null,"unit_price_cents": number
                  }
                  Update: {
                    "id"?: string,"membership_tier"?: string | null,"order_id"?: string,"product_id"?: string,"qty"?: number,"size"?: string | null,"unit_price_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "amount_total_cents": number,"cancelled_at": string | null,"created_at": string,"customer_email": string,"customer_name": string,"customer_phone": string | null,"fulfilled_at": string | null,"guest_token_hash": string | null,"id": string,"paid_at": string | null,"payment_amount_cents": number | null,"payment_date": string | null,"payment_method": string | null,"payment_note": string | null,"payment_ref": string | null,"player_id": string | null,"proof_content_type": string | null,"proof_path": string | null,"proof_uploaded_at": string | null,"reference": string,"refunded_at": string | null,"shipping_address": string | null,"status": string,"status_note": string | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_total_cents": number,"cancelled_at"?: string | null,"created_at"?: string,"customer_email": string,"customer_name": string,"customer_phone"?: string | null,"fulfilled_at"?: string | null,"guest_token_hash"?: string | null,"id"?: string,"paid_at"?: string | null,"payment_amount_cents"?: number | null,"payment_date"?: string | null,"payment_method"?: string | null,"payment_note"?: string | null,"payment_ref"?: string | null,"player_id"?: string | null,"proof_content_type"?: string | null,"proof_path"?: string | null,"proof_uploaded_at"?: string | null,"reference": string,"refunded_at"?: string | null,"shipping_address"?: string | null,"status"?: string,"status_note"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "amount_total_cents"?: number,"cancelled_at"?: string | null,"created_at"?: string,"customer_email"?: string,"customer_name"?: string,"customer_phone"?: string | null,"fulfilled_at"?: string | null,"guest_token_hash"?: string | null,"id"?: string,"paid_at"?: string | null,"payment_amount_cents"?: number | null,"payment_date"?: string | null,"payment_method"?: string | null,"payment_note"?: string | null,"payment_ref"?: string | null,"player_id"?: string | null,"proof_content_type"?: string | null,"proof_path"?: string | null,"proof_uploaded_at"?: string | null,"reference"?: string,"refunded_at"?: string | null,"shipping_address"?: string | null,"status"?: string,"status_note"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "orders_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "orders_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"penalty_awards": {
                  Row: {
                    "awarded_by": string | null,"created_at": string,"id": string,"innings_id": string,"match_id": string,"reason": string,"runs": number,"to_side": Database["public"]['Enums']["team_side"]
                  }
                  ComputedFields: never
                  Insert: {
                    "awarded_by"?: string | null,"created_at"?: string,"id"?: string,"innings_id": string,"match_id": string,"reason": string,"runs": number,"to_side": Database["public"]['Enums']["team_side"]
                  }
                  Update: {
                    "awarded_by"?: string | null,"created_at"?: string,"id"?: string,"innings_id"?: string,"match_id"?: string,"reason"?: string,"runs"?: number,"to_side"?: Database["public"]['Enums']["team_side"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "penalty_awards_innings_id_fkey"
      columns: ["innings_id"]
isOneToOne: false
      referencedRelation: "innings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "penalty_awards_innings_id_fkey"
      columns: ["innings_id"]
isOneToOne: false
      referencedRelation: "live_match_state"
      referencedColumns: ["innings_id"]
    },{
      foreignKeyName: "penalty_awards_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "penalty_awards_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"player_availability": {
                  Row: {
                    "id": string,"match_id": string | null,"note": string | null,"player_id": string,"status": string,"submitted_at": string,"submitted_by": string | null,"updated_at": string,"window_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"match_id"?: string | null,"note"?: string | null,"player_id": string,"status": string,"submitted_at"?: string,"submitted_by"?: string | null,"updated_at"?: string,"window_id": string
                  }
                  Update: {
                    "id"?: string,"match_id"?: string | null,"note"?: string | null,"player_id"?: string,"status"?: string,"submitted_at"?: string,"submitted_by"?: string | null,"updated_at"?: string,"window_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_availability_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "player_availability_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_availability_window_id_fkey"
      columns: ["window_id"]
isOneToOne: false
      referencedRelation: "availability_windows"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_availability_window_id_fkey"
      columns: ["window_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["window_id"]
    }
                  ]
                },"player_claim_invites": {
                  Row: {
                    "invited_at": string,"invited_by": string | null,"invitee_email": string,"player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "invited_at"?: string,"invited_by"?: string | null,"invitee_email": string,"player_id": string
                  }
                  Update: {
                    "invited_at"?: string,"invited_by"?: string | null,"invitee_email"?: string,"player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_claim_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_claim_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_claim_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_claim_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"player_claims": {
                  Row: {
                    "claimant_email": string,"created_at": string,"id": string,"note": string | null,"player_id": string,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "claimant_email": string,"created_at"?: string,"id"?: string,"note"?: string | null,"player_id": string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "claimant_email"?: string,"created_at"?: string,"id"?: string,"note"?: string | null,"player_id"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_claims_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_claims_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_claims_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_claims_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"player_guardians": {
                  Row: {
                    "created_at": string,"created_by": string | null,"guardian_user_id": string,"player_id": string,"relationship": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"guardian_user_id": string,"player_id": string,"relationship"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"guardian_user_id"?: string,"player_id"?: string,"relationship"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_guardians_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_guardians_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_guardians_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_guardians_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"player_private": {
                  Row: {
                    "date_of_birth": string | null,"email": string | null,"emergency_contact_name": string | null,"emergency_contact_phone": string | null,"medical_notes": string | null,"phone": string | null,"player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date_of_birth"?: string | null,"email"?: string | null,"emergency_contact_name"?: string | null,"emergency_contact_phone"?: string | null,"medical_notes"?: string | null,"phone"?: string | null,"player_id": string
                  }
                  Update: {
                    "date_of_birth"?: string | null,"email"?: string | null,"emergency_contact_name"?: string | null,"emergency_contact_phone"?: string | null,"medical_notes"?: string | null,"phone"?: string | null,"player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_private_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_private_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_private_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_private_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"players": {
                  Row: {
                    "archived_at": string | null,"awaiting_consent": boolean,"batting_style": string | null,"bowling_style": string | null,"created_at": string,"first_name": string,"id": string,"is_active": boolean,"is_junior": boolean,"jersey_number": number | null,"last_name": string,"playing_role": string | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"awaiting_consent"?: boolean,"batting_style"?: string | null,"bowling_style"?: string | null,"created_at"?: string,"first_name": string,"id"?: string,"is_active"?: boolean,"is_junior"?: boolean,"jersey_number"?: number | null,"last_name": string,"playing_role"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"awaiting_consent"?: boolean,"batting_style"?: string | null,"bowling_style"?: string | null,"created_at"?: string,"first_name"?: string,"id"?: string,"is_active"?: boolean,"is_junior"?: boolean,"jersey_number"?: number | null,"last_name"?: string,"playing_role"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"products": {
                  Row: {
                    "category": string,"created_at": string,"description": string | null,"id": string,"image_path": string | null,"is_active": boolean,"membership_tier": string | null,"name": string,"price_cents": number,"sizes": (string)[] | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"description"?: string | null,"id"?: string,"image_path"?: string | null,"is_active"?: boolean,"membership_tier"?: string | null,"name": string,"price_cents": number,"sizes"?: (string)[] | null,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"image_path"?: string | null,"is_active"?: boolean,"membership_tier"?: string | null,"name"?: string,"price_cents"?: number,"sizes"?: (string)[] | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"safeguarding_checks": {
                  Row: {
                    "check_type": string,"created_at": string,"expires_on": string | null,"id": string,"issued_on": string,"notes": string | null,"reference": string | null,"subject_user_id": string | null,"updated_at": string,"verified_by": string | null,"verified_on": string,"volunteer_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "check_type": string,"created_at"?: string,"expires_on"?: string | null,"id"?: string,"issued_on": string,"notes"?: string | null,"reference"?: string | null,"subject_user_id"?: string | null,"updated_at"?: string,"verified_by"?: string | null,"verified_on"?: string,"volunteer_name"?: string | null
                  }
                  Update: {
                    "check_type"?: string,"created_at"?: string,"expires_on"?: string | null,"id"?: string,"issued_on"?: string,"notes"?: string | null,"reference"?: string | null,"subject_user_id"?: string | null,"updated_at"?: string,"verified_by"?: string | null,"verified_on"?: string,"volunteer_name"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"seasons": {
                  Row: {
                    "created_at": string,"end_date": string,"id": string,"is_active": boolean,"name": string,"start_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date": string,"id"?: string,"is_active"?: boolean,"name": string,"start_date": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"start_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"selections": {
                  Row: {
                    "announced_at": string | null,"confirmed_at": string | null,"confirmed_by": string | null,"created_at": string,"match_id": string,"override_reason": string | null,"player_id": string,"position": number | null,"role": string,"selected_by": string | null,"status": string,"updated_at": string,"withdrawal_kind": string | null,"withdrawn_at": string | null,"withdrawn_by": string | null,"withdrawn_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "announced_at"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"match_id": string,"override_reason"?: string | null,"player_id": string,"position"?: number | null,"role"?: string,"selected_by"?: string | null,"status"?: string,"updated_at"?: string,"withdrawal_kind"?: string | null,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null,"withdrawn_reason"?: string | null
                  }
                  Update: {
                    "announced_at"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"match_id"?: string,"override_reason"?: string | null,"player_id"?: string,"position"?: number | null,"role"?: string,"selected_by"?: string | null,"status"?: string,"updated_at"?: string,"withdrawal_kind"?: string | null,"withdrawn_at"?: string | null,"withdrawn_by"?: string | null,"withdrawn_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "selections_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "selections_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "selections_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "selections_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "selections_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "selections_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    }
                  ]
                },"team_competitions": {
                  Row: {
                    "competition_id": string,"created_at": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id": string,"created_at"?: string,"team_id": string
                  }
                  Update: {
                    "competition_id"?: string,"created_at"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_competitions_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_competitions_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"team_players": {
                  Row: {
                    "created_at": string,"player_id": string,"season_id": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"player_id": string,"season_id": string,"team_id": string
                  }
                  Update: {
                    "created_at"?: string,"player_id"?: string,"season_id"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "team_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "team_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "team_players_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"team_staff": {
                  Row: {
                    "created_at": string,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"team_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_staff_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "age_group": string | null,"category": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"short_name": string | null,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "age_group"?: string | null,"category"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"short_name"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "age_group"?: string | null,"category"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"short_name"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_roles": {
                  Row: {
                    "granted_at": string,"granted_by": string | null,"role": Database["public"]['Enums']["capability"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"granted_by"?: string | null,"role": Database["public"]['Enums']["capability"],"user_id": string
                  }
                  Update: {
                    "granted_at"?: string,"granted_by"?: string | null,"role"?: Database["public"]['Enums']["capability"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "audit_events": {
                  Row: {
                    "action": string | null,"actor_kind": string | null,"actor_roles": (string)[] | null,"actor_user_id": string | null,"changed_fields": (string)[] | null,"id": number | null,"new_values": Json | null,"occurred_at": string | null,"old_values": Json | null,"record_id": string | null,"request_id": string | null,"source": string | null,"table_name": string | null,"txid": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"batter_bowler_matchups": {
                  Row: {
                    "balls": number | null,"batter_name": string | null,"batter_player_id": string | null,"boundaries": number | null,"bowler_name": string | null,"bowler_player_id": string | null,"dismissals": number | null,"opponent_id": string | null,"runs": number | null,"strike_rate": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"batting_scorecard": {
                  Row: {
                    "actual_batting_position": number | null,"balls_faced": number | null,"dismissal_text": string | null,"dismissal_type": string | null,"fours": number | null,"innings_id": string | null,"is_captain": boolean | null,"is_keeper": boolean | null,"match_id": string,"match_player_id": string | null,"nickname": string | null,"not_out": boolean | null,"opposition_name": string,"player_id": string | null,"player_name": string | null,"runs": number | null,"side": Database["public"]['Enums']["team_side"] | null,"sixes": number | null,"strike_rate": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"bowler_over_consistency": {
                  Row: {
                    "overs": number | null,"player_id": string | null,"player_name": string | null,"runs_sq_total": number | null,"runs_total": number | null,"season_id": string,"team_category": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"bowler_wicket_breakdown": {
                  Row: {
                    "batting_tier": string | null,"dismissal_type": Database["public"]['Enums']["dismissal_type"] | null,"over_number": number,"player_id": string | null,"player_name": string | null,"season_id": string,"team_category": string,"wickets": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"bowling_pair_stats": {
                  Row: {
                    "combined_balls": number | null,"combined_economy": number | null,"combined_runs": number | null,"combined_wickets": number | null,"innings_id": string,"match_id": string,"player1_id": string | null,"player1_name": string | null,"player2_id": string | null,"player2_name": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"bowling_scorecard": {
                  Row: {
                    "boundaries": number | null,"economy": number | null,"innings_id": string,"legal_balls": number | null,"maidens": number | null,"match_id": string,"match_player_id": string | null,"no_balls": number | null,"opposition_name": string,"player_id": string | null,"player_name": string | null,"runs_conceded": number | null,"side": Database["public"]['Enums']["team_side"] | null,"team_category": string,"wickets": number | null,"wides": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"career_batting_stats": {
                  Row: {
                    "average": number | null,"balls_faced": number | null,"dismissals": number | null,"ducks": number | null,"fifties": number | null,"fours": number | null,"highest_score": number | null,"hundreds": number | null,"innings": number | null,"matches": number | null,"not_outs": number | null,"player_id": string | null,"player_name": string | null,"sixes": number | null,"strike_rate": number | null,"team_category": string,"total_runs": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"career_batting_totals": {
                  Row: {
                    "average": number | null,"balls_faced": number | null,"dismissals": number | null,"ducks": number | null,"fifties": number | null,"fours": number | null,"highest_score": number | null,"hundreds": number | null,"innings": number | null,"matches": number | null,"not_outs": number | null,"player_id": string | null,"player_name": string | null,"sixes": number | null,"strike_rate": number | null,"total_runs": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"career_bowling_stats": {
                  Row: {
                    "average": number | null,"best_bowling_runs": number | null,"best_bowling_wickets": number | null,"boundaries": number | null,"economy": number | null,"legal_balls": number | null,"maidens": number | null,"matches": number | null,"no_balls": number | null,"player_id": string | null,"player_name": string | null,"runs_conceded": number | null,"team_category": string,"wickets": number | null,"wides": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"career_bowling_totals": {
                  Row: {
                    "average": number | null,"best_bowling_runs": number | null,"best_bowling_wickets": number | null,"boundaries": number | null,"economy": number | null,"legal_balls": number | null,"maidens": number | null,"matches": number | null,"no_balls": number | null,"player_id": string | null,"player_name": string | null,"runs_conceded": number | null,"wickets": number | null,"wides": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"career_fielding_stats": {
                  Row: {
                    "catches": number | null,"caught_bowled": number | null,"matches": number | null,"player_id": string | null,"player_name": string | null,"run_outs": number | null,"stumpings": number | null,"team_category": string,"total_dismissals": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"competition_batting_stats": {
                  Row: {
                    "average": number | null,"balls_faced": number | null,"competition_id": string | null,"dismissals": number | null,"ducks": number | null,"fifties": number | null,"fours": number | null,"highest_score": number | null,"hundreds": number | null,"innings": number | null,"matches": number | null,"not_outs": number | null,"player_id": string | null,"player_name": string | null,"sixes": number | null,"strike_rate": number | null,"team_category": string,"total_runs": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"competition_bowling_stats": {
                  Row: {
                    "average": number | null,"best_bowling_runs": number | null,"best_bowling_wickets": number | null,"boundaries": number | null,"competition_id": string | null,"economy": number | null,"legal_balls": number | null,"maidens": number | null,"matches": number | null,"no_balls": number | null,"player_id": string | null,"player_name": string | null,"runs_conceded": number | null,"team_category": string,"wickets": number | null,"wides": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"competition_fielding_stats": {
                  Row: {
                    "catches": number | null,"caught_bowled": number | null,"competition_id": string | null,"matches": number | null,"player_id": string | null,"player_name": string | null,"run_outs": number | null,"stumpings": number | null,"team_category": string,"total_dismissals": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dismissal_analysis": {
                  Row: {
                    "dismissal_count": number | null,"dismissal_type": Database["public"]['Enums']["dismissal_type"] | null,"player_id": string | null,"player_name": string | null,"season_id": string,"team_category": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"fielding_match_impact": {
                  Row: {
                    "matches_with_dismissal": number | null,"player_id": string | null,"player_name": string | null,"season_id": string,"team_category": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"gallery_tag_status": {
                  Row: {
                    "album_id": string,"is_cleared": boolean | null,"photo_id": string,"player_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "gallery_photo_players_photo_id_fkey"
      columns: ["photo_id"]
isOneToOne: false
      referencedRelation: "gallery_photos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gallery_photo_players_photo_id_fkey"
      columns: ["photo_id"]
isOneToOne: false
      referencedRelation: "public_gallery_photos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gallery_photo_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "gallery_photos_album_id_fkey"
      columns: ["album_id"]
isOneToOne: false
      referencedRelation: "gallery_albums"
      referencedColumns: ["id"]
    }
                  ]
                },"live_match_state": {
                  Row: {
                    "batting_side": Database["public"]['Enums']["team_side"],"current_bowler_id": string | null,"current_non_striker_id": string | null,"current_striker_id": string | null,"extras_byes": number | null,"extras_leg_byes": number | null,"extras_no_balls": number | null,"extras_wides": number | null,"innings_id": string,"innings_number": number,"legal_balls": number | null,"match_id": string,"next_ball_is_free_hit": boolean | null,"status": Database["public"]['Enums']["innings_status"],"total_runs": number | null,"wickets": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "ball_events_batter_id_fkey"
      columns: ["current_striker_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ball_events_bowler_id_fkey"
      columns: ["current_bowler_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ball_events_non_striker_id_fkey"
      columns: ["current_non_striker_id"]
isOneToOne: false
      referencedRelation: "match_players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "innings_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_availability"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "innings_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"match_availability": {
                  Row: {
                    "match_id": string,"note": string | null,"player_id": string,"status": string,"submitted_at": string,"whole_window": boolean | null,"window_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_age_groups"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_reliability"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_availability_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_availability_window_id_fkey"
      columns: ["window_id"]
isOneToOne: false
      referencedRelation: "availability_windows"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_availability_window_id_fkey"
      columns: ["window_id"]
isOneToOne: false
      referencedRelation: "window_asked_players"
      referencedColumns: ["window_id"]
    }
                  ]
                },"match_scoring_status": {
                  Row: {
                    "match_id": string | null,"scorer_display_name": string | null,"since": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"over_scoring_stats": {
                  Row: {
                    "competition_id": string | null,"innings_count": number | null,"over_number": number,"season_id": string,"team_category": string,"total_runs": number | null,"wickets": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_competition_id_fkey"
      columns: ["competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"partnership_stats": {
                  Row: {
                    "innings_id": string,"partnership_balls": number | null,"partnership_runs": number | null,"player1_id": string | null,"player1_name": string | null,"player2_id": string | null,"player2_name": string | null,"strike_rate": number | null,"wicket_number": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"phase_batting_stats": {
                  Row: {
                    "balls": number | null,"boundaries": number | null,"dismissals": number | null,"dot_balls": number | null,"phase": string | null,"player_id": string | null,"runs": number | null,"season_id": string,"strike_rate": number | null,"team_category": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"phase_bowling_stats": {
                  Row: {
                    "boundaries": number | null,"dot_balls": number | null,"economy": number | null,"legal_balls": number | null,"phase": string | null,"player_id": string | null,"runs_conceded": number | null,"season_id": string,"team_category": string,"wickets": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"player_age_groups": {
                  Row: {
                    "age_group": string | null,"age_group_rank": number | null,"flag_mismatch": boolean | null,"player_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"player_membership_status": {
                  Row: {
                    "is_member": boolean | null,"player_id": string | null,"tier": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"player_reliability": {
                  Row: {
                    "availability_rate": number | null,"available_count": number | null,"commitment_rate": number | null,"player_id": string,"player_name": string | null,"season_id": string | null,"tentative_count": number | null,"times_did_not_play": number | null,"times_selected": number | null,"times_withdrawn": number | null,"total_windows": number | null,"unavailable_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"public_gallery_people": {
                  Row: {
                    "album_id": string | null,"display_name": string | null,"photo_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"public_gallery_photos": {
                  Row: {
                    "album_id": string,"alt_text": string,"caption": string | null,"created_at": string,"height": number,"id": string,"sort_order": number,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                           "album_id"?: string | null,"alt_text"?: string | null,"caption"?: string | null,"created_at"?: string | null,"height"?: number | null,"id"?: string | null,"sort_order"?: number | null,"width"?: number | null
                         }
                        Update: {
                           "album_id"?: string | null,"alt_text"?: string | null,"caption"?: string | null,"created_at"?: string | null,"height"?: number | null,"id"?: string | null,"sort_order"?: number | null,"width"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "gallery_photos_album_id_fkey"
      columns: ["album_id"]
isOneToOne: false
      referencedRelation: "gallery_albums"
      referencedColumns: ["id"]
    }
                  ]
                },"public_match_players": {
                  Row: {
                    "actual_batting_position": number | null,"batting_order": number | null,"display_name": string | null,"id": string | null,"is_captain": boolean | null,"is_keeper": boolean | null,"is_substitute": boolean | null,"match_id": string | null,"player_id": string | null,"side": Database["public"]['Enums']["team_side"] | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"public_player_names": {
                  Row: {
                    "display_name": string | null,"id": string | null,"is_junior": boolean | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"public_players": {
                  Row: {
                    "batting_style": string | null,"bowling_style": string | null,"display_name": string | null,"id": string | null,"is_active": boolean | null,"is_junior": boolean | null,"jersey_number": number | null,"playing_role": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"public_selections": {
                  Row: {
                    "match_id": string | null,"player_id": string | null,"position": number | null,"role": string | null,"status": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"scoring_intent": {
                  Row: {
                    "dots": number | null,"fours": number | null,"legal_balls": number | null,"player_id": string | null,"player_name": string | null,"season_id": string,"singles": number | null,"sixes": number | null,"team_category": string,"threes": number | null,"twos": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"season_batting_stats": {
                  Row: {
                    "average": number | null,"balls_faced": number | null,"dismissals": number | null,"ducks": number | null,"fifties": number | null,"fours": number | null,"highest_score": number | null,"hundreds": number | null,"innings": number | null,"matches": number | null,"not_outs": number | null,"player_id": string | null,"player_name": string | null,"season_id": string,"sixes": number | null,"strike_rate": number | null,"team_category": string,"total_runs": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"season_bowling_stats": {
                  Row: {
                    "average": number | null,"best_bowling_runs": number | null,"best_bowling_wickets": number | null,"boundaries": number | null,"economy": number | null,"legal_balls": number | null,"maidens": number | null,"matches": number | null,"no_balls": number | null,"player_id": string | null,"player_name": string | null,"runs_conceded": number | null,"season_id": string,"team_category": string,"wickets": number | null,"wides": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"season_fielding_stats": {
                  Row: {
                    "catches": number | null,"caught_bowled": number | null,"matches": number | null,"player_id": string | null,"player_name": string | null,"run_outs": number | null,"season_id": string,"stumpings": number | null,"team_category": string,"total_dismissals": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"team_batting_stats": {
                  Row: {
                    "average": number | null,"balls_faced": number | null,"dismissals": number | null,"ducks": number | null,"fifties": number | null,"fours": number | null,"highest_score": number | null,"hundreds": number | null,"innings": number | null,"matches": number | null,"not_outs": number | null,"player_id": string | null,"player_name": string | null,"season_id": string | null,"sixes": number | null,"strike_rate": number | null,"team_category": string | null,"team_id": string | null,"total_runs": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"team_bowling_stats": {
                  Row: {
                    "average": number | null,"best_bowling_runs": number | null,"best_bowling_wickets": number | null,"boundaries": number | null,"economy": number | null,"legal_balls": number | null,"maidens": number | null,"matches": number | null,"no_balls": number | null,"player_id": string | null,"player_name": string | null,"runs_conceded": number | null,"season_id": string | null,"team_category": string | null,"team_id": string | null,"wickets": number | null,"wides": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"team_fielding_stats": {
                  Row: {
                    "catches": number | null,"caught_bowled": number | null,"matches": number | null,"player_id": string | null,"player_name": string | null,"run_outs": number | null,"season_id": string | null,"stumpings": number | null,"team_category": string | null,"team_id": string | null,"total_dismissals": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"window_asked_players": {
                  Row: {
                    "player_id": string,"window_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "abandon_match":
{ Args: { "match_id": string,"reason": string }; Returns: undefined
                           },
"accept_guardian_invite":
{ Args: { "player_id": string,"relationship": string,"version": string }; Returns: undefined
                           },
"accept_handover":
{ Args: { "match_id": string,"session_id": string }; Returns: Json
                           },
"acquire_scoring_lock":
{ Args: { "match_id": string,"session_id": string }; Returns: Json
                           },
"add_dependant":
{ Args: { "date_of_birth": string,"first_name": string,"last_name": string,"relationship": string }; Returns: string
                           },
"add_gallery_photo":
{ Args: { "album_id": string,"alt_text": string,"caption": string,"height": number,"photo_id": string,"width": number }; Returns: string
                           },
"amend_match_setup":
{ Args: { "away_xi": Json,"home_xi": Json,"match_id": string }; Returns: undefined
                           },
"announce_selection":
{ Args: { "match_id": string }; Returns: number
                           },
"attach_payment_proof":
{ Args: { "file_path": string,"order_id": string,"token": string }; Returns: Json
                           },
"award_penalty_runs":
{ Args: { "match_id": string,"reason": string,"runs": number,"session_id": string,"to_side": Database["public"]['Enums']["team_side"] }; Returns: undefined
                           },
"cancel_claim":
{ Args: { "claim_id": string }; Returns: undefined
                           },
"cancel_order":
{ Args: { "order_id": string,"reason": string }; Returns: undefined
                           },
"complete_match":
{ Args: { "match_id": string,"session_id": string }; Returns: Json
                           },
"confirm_selection":
{ Args: { "match_id": string,"player_id": string }; Returns: undefined
                           },
"correct_ball":
{ Args: { "ball_id": string,"patch": Json,"session_id": string }; Returns: {
              "ball_in_over": number,
"batter_id": string,
"bowler_id": string,
"bowling_type": string | null,
"commentary": string | null,
"created_at": string,
"decision_quality": string | null,
"dismissal_type": Database["public"]['Enums']["dismissal_type"] | null,
"dismissed_player_id": string | null,
"execution_quality": string | null,
"extras_runs": number,
"extras_type": Database["public"]['Enums']["extras_type"] | null,
"fielder_id": string | null,
"fielder_substitute_name": string | null,
"fielder2_id": string | null,
"fielder2_substitute_name": string | null,
"id": string,
"innings_id": string,
"is_boundary_four": boolean,
"is_boundary_six": boolean,
"is_non_delivery": boolean,
"match_id": string,
"noball_runs_type": string | null,
"non_striker_id": string,
"over_number": number,
"penalty_reason": string | null,
"penalty_to_fielding": boolean,
"pitch_length": string | null,
"pitch_line": string | null,
"runs_off_bat": number,
"sequence_number": number,
"shot_type": string | null,
"wagon_x": number | null,
"wagon_y": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "ball_events"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_my_player":
{ Args: { "date_of_birth": string,"first_name": string,"last_name": string,"phone"?: string }; Returns: string
                           },
"create_order":
{ Args: { "customer": Json,"items": Json,"player_id"?: string }; Returns: Json
                           },
"declare_innings":
{ Args: { "innings_id": string,"session_id": string }; Returns: undefined
                           },
"decline_guardian_invite":
{ Args: { "player_id": string }; Returns: undefined
                           },
"delete_gallery_album":
{ Args: { "album_id": string }; Returns: undefined
                           },
"delete_gallery_photo":
{ Args: { "photo_id": string }; Returns: undefined
                           },
"delete_safeguarding_check":
{ Args: { "check_id": string }; Returns: undefined
                           },
"email_delivery_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"enabled_modules":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"end_innings":
{ Args: { "innings_id": string,"reason": string,"session_id": string }; Returns: undefined
                           },
"erase_audit_subject":
{ Args: { "player_id": string,"subject_email": string,"user_id": string }; Returns: number
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fulfil_order":
{ Args: { "order_id": string }; Returns: undefined
                           },
"get_order_by_token":
{ Args: { "token": string }; Returns: Json
                           },
"give_consent":
{ Args: { "kind": string,"player_id": string,"version": string }; Returns: undefined
                           },
"grant_role":
{ Args: { "role": Database["public"]['Enums']["capability"],"user_id": string }; Returns: undefined
                           },
"import_learners":
{ Args: { "learners": Json,"season_id": string }; Returns: Json
                           },
"invite_dependant_claim":
{ Args: { "invitee_email": string,"player_id": string }; Returns: undefined
                           },
"invite_guardian":
{ Args: { "email": string,"player_id": string }; Returns: boolean
                           },
"list_audit_events":
{ Args: { "actor"?: string,"before_id"?: number,"from_ts"?: string,"page_size"?: number,"record_id"?: string,"table_name"?: string,"to_ts"?: string }; Returns: {
              "action": string | null,
"actor_kind": string | null,
"actor_roles": (string)[] | null,
"actor_user_id": string | null,
"changed_fields": (string)[] | null,
"id": number | null,
"new_values": Json | null,
"occurred_at": string | null,
"old_values": Json | null,
"record_id": string | null,
"request_id": string | null,
"source": string | null,
"table_name": string | null,
"txid": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "audit_events"
        isOneToOne: false
        isSetofReturn: true
      } },
"list_coaches":
{ Args: Record<PropertyKey, never>; Returns: {
              "name": string,"team_ids": (string)[],"user_id": string
            }[]
                           },
"list_email_failures":
{ Args: { "max_rows"?: number }; Returns: {
              "attempts": number,"created_at": string,"dead_at": string,"id": string,"kind": string,"last_error": string,"subject": string,"to_email": string
            }[]
                           },
"list_guarded_players":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"list_guardian_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"emailed_at": string,"first_name": string,"last_name": string,"player_id": string,"status": string,"teams": (string)[],"waiting": boolean
            }[]
                           },
"list_outstanding_fees":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount_cents": number,"first_name": string,"is_junior": boolean,"last_name": string,"order_created_at": string,"order_id": string,"order_reference": string,"player_id": string,"status": string,"tier": string,"valid_until": string
            }[]
                           },
"list_safeguarding_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_scorers":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"user_id": string
            }[]
                           },
"mark_notifications_read":
{ Args: { "ids": (string)[] }; Returns: number
                           },
"mark_order_paid":
{ Args: { "amount_cents"?: number,"order_id": string,"override_note"?: string,"paid_on"?: string,"payment_method"?: string,"payment_ref"?: string }; Returns: undefined
                           },
"merge_teams":
{ Args: { "from_team_id": string,"into_team_id": string }; Returns: number
                           },
"my_capabilities":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["capability"])[]
                           },
"my_coached_teams":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"my_editable_players":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"my_guardian_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "first_name": string,"last_initial": string,"player_id": string,"waiting": boolean
            }[]
                           },
"my_pending_handover":
{ Args: { "match_id": string }; Returns: boolean
                           },
"my_safeguarding_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"prepare_my_erasure":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"record_ball":
{ Args: { "ball": Json,"expected_sequence": number,"session_id": string }; Returns: {
              "ball_in_over": number,
"batter_id": string,
"bowler_id": string,
"bowling_type": string | null,
"commentary": string | null,
"created_at": string,
"decision_quality": string | null,
"dismissal_type": Database["public"]['Enums']["dismissal_type"] | null,
"dismissed_player_id": string | null,
"execution_quality": string | null,
"extras_runs": number,
"extras_type": Database["public"]['Enums']["extras_type"] | null,
"fielder_id": string | null,
"fielder_substitute_name": string | null,
"fielder2_id": string | null,
"fielder2_substitute_name": string | null,
"id": string,
"innings_id": string,
"is_boundary_four": boolean,
"is_boundary_six": boolean,
"is_non_delivery": boolean,
"match_id": string,
"noball_runs_type": string | null,
"non_striker_id": string,
"over_number": number,
"penalty_reason": string | null,
"penalty_to_fielding": boolean,
"pitch_length": string | null,
"pitch_line": string | null,
"runs_off_bat": number,
"sequence_number": number,
"shot_type": string | null,
"wagon_x": number | null,
"wagon_y": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "ball_events"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_match_result":
{ Args: { "match_id": string,"result": Json }; Returns: string
                           },
"refund_order":
{ Args: { "order_id": string,"reason": string }; Returns: undefined
                           },
"release_scoring_lock":
{ Args: { "match_id": string,"session_id": string }; Returns: undefined
                           },
"remind_guardians":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"rename_opposition_player":
{ Args: { "first_name": string,"last_name": string,"opposition_player_id": string }; Returns: undefined
                           },
"renew_scoring_lock":
{ Args: { "match_id": string,"session_id": string }; Returns: Json
                           },
"reorder_gallery_photos":
{ Args: { "album_id": string,"photo_ids": (string)[] }; Returns: undefined
                           },
"request_handover":
{ Args: { "match_id": string,"to_user_id": string }; Returns: undefined
                           },
"request_payment_proof_upload":
{ Args: { "content_type": string,"order_id": string,"size_bytes": number,"token": string }; Returns: Json
                           },
"retry_email":
{ Args: { "email_id": string }; Returns: undefined
                           },
"review_claim":
{ Args: { "approve": boolean,"claim_id": string,"note": string }; Returns: undefined
                           },
"revise_innings":
{ Args: { "innings_id": string,"is_dls"?: boolean,"overs"?: number,"session_id"?: string,"target"?: number }; Returns: undefined
                           },
"revoke_role":
{ Args: { "role": Database["public"]['Enums']["capability"],"user_id": string }; Returns: undefined
                           },
"save_gallery_album":
{ Args: { "album_id": string,"description": string,"event_date": string,"is_published": boolean,"match_id": string,"title": string }; Returns: string
                           },
"save_safeguarding_check":
{ Args: { "check_id": string,"check_type": string,"expires_on": string,"issued_on": string,"notes": string,"reference": string,"subject_user_id": string,"volunteer_name": string }; Returns: string
                           },
"save_selection":
{ Args: { "match_id": string,"picks": Json }; Returns: number
                           },
"save_squad":
{ Args: { "expected"?: (string)[],"player_ids": (string)[],"season_id": string,"team_id": string }; Returns: number
                           },
"save_team_coaches":
{ Args: { "expected"?: (string)[],"team_id": string,"user_ids": (string)[] }; Returns: number
                           },
"set_email_notifications":
{ Args: { "enabled": boolean }; Returns: undefined
                           },
"set_gallery_photos_published":
{ Args: { "photo_ids": (string)[],"published": boolean }; Returns: number
                           },
"set_match_free_hit":
{ Args: { "free_hit": boolean,"match_id": string,"session_id"?: string }; Returns: undefined
                           },
"start_innings":
{ Args: { "bowler_id": string,"innings_no": number,"match_id": string,"non_striker_id": string,"striker_id": string }; Returns: string
                           },
"start_match":
{ Args: { "away_xi": Json,"home_xi": Json,"match_id": string,"toss_decision": Database["public"]['Enums']["toss_decision"],"toss_winner": Database["public"]['Enums']["team_side"] }; Returns: undefined
                           },
"submit_availability":
{ Args: { "note": string,"player_id": string,"status": string,"window_id": string }; Returns: undefined
                           },
"submit_claim":
{ Args: { "note": string,"player_id": string }; Returns: string
                           },
"submit_enquiry":
{ Args: { "email": string,"message": string,"name": string,"phone": string,"subject": string }; Returns: string
                           },
"submit_match_availability":
{ Args: { "match_id": string,"note": string,"player_id": string,"status": string,"window_id": string }; Returns: undefined
                           },
"undo_last_ball":
{ Args: { "innings_id": string,"session_id": string }; Returns: string
                           },
"update_gallery_photo":
{ Args: { "alt_text": string,"caption": string,"photo_id": string,"player_ids": (string)[] }; Returns: undefined
                           },
"update_my_player_private":
{ Args: { "patch": Json,"player_id": string }; Returns: undefined
                           },
"withdraw_consent":
{ Args: { "consent_id": string }; Returns: undefined
                           },
"withdraw_selection":
{ Args: { "match_id": string,"player_id": string,"reason": string }; Returns: undefined
                           }
          }
          Enums: {
            "capability": "admin"|"coach"|"scorer"|"shop","competition_type": "league"|"cup"|"friendly"|"tour","dismissal_type": "bowled"|"caught"|"lbw"|"run_out"|"stumped"|"hit_wicket"|"handled_ball"|"obstructing_field"|"timed_out"|"retired_hurt"|"retired_out","extras_type": "wide"|"no_ball"|"bye"|"leg_bye"|"penalty","innings_status": "pending"|"in_progress"|"completed"|"declared","match_format": "t20"|"odi"|"test"|"hundred"|"club","match_result_type": "win"|"loss"|"tie"|"no_result"|"abandoned"|"draw","match_status": "upcoming"|"in_progress"|"innings_break"|"completed"|"abandoned"|"cancelled","team_side": "home"|"away","toss_decision": "bat"|"field"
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
            "capability": ["admin", "coach", "scorer", "shop"],"competition_type": ["league", "cup", "friendly", "tour"],"dismissal_type": ["bowled", "caught", "lbw", "run_out", "stumped", "hit_wicket", "handled_ball", "obstructing_field", "timed_out", "retired_hurt", "retired_out"],"extras_type": ["wide", "no_ball", "bye", "leg_bye", "penalty"],"innings_status": ["pending", "in_progress", "completed", "declared"],"match_format": ["t20", "odi", "test", "hundred", "club"],"match_result_type": ["win", "loss", "tie", "no_result", "abandoned", "draw"],"match_status": ["upcoming", "in_progress", "innings_break", "completed", "abandoned", "cancelled"],"team_side": ["home", "away"],"toss_decision": ["bat", "field"]
          }
        }
} as const
