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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      absence_reports: {
        Row: {
          created_at: string
          id: string
          parent_id: string
          reason: string
          report_date: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          student_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          parent_id: string
          reason: string
          report_date: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          parent_id?: string
          reason?: string
          report_date?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "absence_reports_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absence_reports_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absence_reports_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_invites: {
        Row: {
          created_at: string
          full_name: string
          id: string
          invite_code: string
          phone: string
          title: string
          used: boolean
        }
        Insert: {
          created_at?: string
          full_name: string
          id?: string
          invite_code?: string
          phone: string
          title?: string
          used?: boolean
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          invite_code?: string
          phone?: string
          title?: string
          used?: boolean
        }
        Relationships: []
      }
      admin_whitelist: {
        Row: {
          created_at: string
          email: string
          id: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
        }
        Relationships: []
      }
      ai_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          alert_type: string
          body: string | null
          class_id: string | null
          created_at: string
          id: string
          learner_id: string | null
          metadata: Json
          scope: string
          severity: string
          title: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_type: string
          body?: string | null
          class_id?: string | null
          created_at?: string
          id?: string
          learner_id?: string | null
          metadata?: Json
          scope?: string
          severity?: string
          title: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_type?: string
          body?: string | null
          class_id?: string | null
          created_at?: string
          id?: string
          learner_id?: string | null
          metadata?: Json
          scope?: string
          severity?: string
          title?: string
        }
        Relationships: []
      }
      ai_chat_conversations: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_chat_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_insights: {
        Row: {
          attendance_trend: Json
          class_id: string | null
          created_at: string
          generated_at: string
          generated_summary: string | null
          id: string
          learner_id: string
          predicted_risk: number | null
          recommendations: Json
          risk_level: Database["public"]["Enums"]["risk_level"]
          risk_score: number
          updated_at: string
        }
        Insert: {
          attendance_trend?: Json
          class_id?: string | null
          created_at?: string
          generated_at?: string
          generated_summary?: string | null
          id?: string
          learner_id: string
          predicted_risk?: number | null
          recommendations?: Json
          risk_level?: Database["public"]["Enums"]["risk_level"]
          risk_score?: number
          updated_at?: string
        }
        Update: {
          attendance_trend?: Json
          class_id?: string | null
          created_at?: string
          generated_at?: string
          generated_summary?: string | null
          id?: string
          learner_id?: string
          predicted_risk?: number | null
          recommendations?: Json
          risk_level?: Database["public"]["Enums"]["risk_level"]
          risk_score?: number
          updated_at?: string
        }
        Relationships: []
      }
      announcement_reads: {
        Row: {
          ack_comment: string | null
          acknowledged_at: string | null
          announcement_id: string
          parent_id: string
          read_at: string
        }
        Insert: {
          ack_comment?: string | null
          acknowledged_at?: string | null
          announcement_id: string
          parent_id: string
          read_at?: string
        }
        Update: {
          ack_comment?: string | null
          acknowledged_at?: string | null
          announcement_id?: string
          parent_id?: string
          read_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_reads_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          attachment_url: string | null
          author_id: string | null
          body: string
          class_ids: string[] | null
          created_at: string
          id: string
          requires_acknowledgement: boolean
          title: string
          updated_at: string
        }
        Insert: {
          attachment_url?: string | null
          author_id?: string | null
          body: string
          class_ids?: string[] | null
          created_at?: string
          id?: string
          requires_acknowledgement?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          attachment_url?: string | null
          author_id?: string | null
          body?: string
          class_ids?: string[] | null
          created_at?: string
          id?: string
          requires_acknowledgement?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      application_drafts: {
        Row: {
          created_at: string
          draft_token: string | null
          id: string
          mode: string
          payload: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          draft_token?: string | null
          id?: string
          mode?: string
          payload?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          draft_token?: string | null
          id?: string
          mode?: string
          payload?: Json
          updated_at?: string
        }
        Relationships: []
      }
      applications: {
        Row: {
          application_type: string
          created_at: string
          decision_note: string | null
          declaration: boolean
          deleted_at: string | null
          deleted_by: string | null
          file_paths: Json
          flag_reasons: string[] | null
          id: string
          learner: Json
          parent1: Json
          parent2: Json | null
          reference_number: string | null
          referral: Json | null
          resolve_note: string | null
          resolved_at: string | null
          resubmission_count: number
          siblings: Json
          status: Database["public"]["Enums"]["app_status"]
          submitted_at: string
          updated_at: string
          verification_checklist: Json
        }
        Insert: {
          application_type?: string
          created_at?: string
          decision_note?: string | null
          declaration?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          file_paths?: Json
          flag_reasons?: string[] | null
          id?: string
          learner: Json
          parent1: Json
          parent2?: Json | null
          reference_number?: string | null
          referral?: Json | null
          resolve_note?: string | null
          resolved_at?: string | null
          resubmission_count?: number
          siblings?: Json
          status?: Database["public"]["Enums"]["app_status"]
          submitted_at?: string
          updated_at?: string
          verification_checklist?: Json
        }
        Update: {
          application_type?: string
          created_at?: string
          decision_note?: string | null
          declaration?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          file_paths?: Json
          flag_reasons?: string[] | null
          id?: string
          learner?: Json
          parent1?: Json
          parent2?: Json | null
          reference_number?: string | null
          referral?: Json | null
          resolve_note?: string | null
          resolved_at?: string | null
          resubmission_count?: number
          siblings?: Json
          status?: Database["public"]["Enums"]["app_status"]
          submitted_at?: string
          updated_at?: string
          verification_checklist?: Json
        }
        Relationships: []
      }
      assignments: {
        Row: {
          attachment_url: string | null
          class_id: string
          created_at: string
          description: string
          due_date: string
          id: string
          teacher_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          attachment_url?: string | null
          class_id: string
          created_at?: string
          description?: string
          due_date: string
          id?: string
          teacher_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          attachment_url?: string | null
          class_id?: string
          created_at?: string
          description?: string
          due_date?: string
          id?: string
          teacher_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_records: {
        Row: {
          class_id: string
          created_at: string
          date: string
          id: string
          lesson_note: string | null
          lesson_subject: string | null
          period_id: string
          status: string
          student_id: string
          teacher_id: string
          updated_at: string
        }
        Insert: {
          class_id: string
          created_at?: string
          date?: string
          id?: string
          lesson_note?: string | null
          lesson_subject?: string | null
          period_id: string
          status?: string
          student_id: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          date?: string
          id?: string
          lesson_note?: string | null
          lesson_subject?: string | null
          period_id?: string
          status?: string
          student_id?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      ces_accounts: {
        Row: {
          created_at: string
          email: string
          id: string
          name: string
          password: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          name: string
          password: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          name?: string
          password?: string
        }
        Relationships: []
      }
      class_subject_teachers: {
        Row: {
          class_id: string
          created_at: string
          id: string
          roster_configured: boolean
          subject_id: string
          teacher_id: string
        }
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          roster_configured?: boolean
          subject_id: string
          teacher_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          roster_configured?: boolean
          subject_id?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_subject_teachers_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_subject_teachers_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      class_subjects: {
        Row: {
          class_id: string
          created_at: string
          id: string
          subject_id: string
        }
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          subject_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_subjects_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_subjects_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      class_teachers: {
        Row: {
          class_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_teachers_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          joined_at: string
          user_id: string
        }
        Insert: {
          conversation_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          last_message_at: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      duty_assignments: {
        Row: {
          created_at: string
          duty_point_id: string
          id: string
          prefect_id: string
          team_id: string
          updated_at: string
          weekday: number
        }
        Insert: {
          created_at?: string
          duty_point_id: string
          id?: string
          prefect_id: string
          team_id: string
          updated_at?: string
          weekday: number
        }
        Update: {
          created_at?: string
          duty_point_id?: string
          id?: string
          prefect_id?: string
          team_id?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "duty_assignments_duty_point_id_fkey"
            columns: ["duty_point_id"]
            isOneToOne: false
            referencedRelation: "duty_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duty_assignments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "duty_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      duty_points: {
        Row: {
          created_at: string
          gender_restriction: string | null
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          gender_restriction?: string | null
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          gender_restriction?: string | null
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      duty_signins: {
        Row: {
          assignment_id: string
          id: string
          prefect_id: string
          signed_at: string
          signed_date: string
        }
        Insert: {
          assignment_id: string
          id?: string
          prefect_id: string
          signed_at?: string
          signed_date?: string
        }
        Update: {
          assignment_id?: string
          id?: string
          prefect_id?: string
          signed_at?: string
          signed_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "duty_signins_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "duty_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      duty_team_members: {
        Row: {
          created_at: string
          id: string
          prefect_id: string
          sort_order: number
          team_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          prefect_id: string
          sort_order?: number
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          prefect_id?: string
          sort_order?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "duty_team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "duty_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      duty_teams: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      enrolled_learners: {
        Row: {
          account_no: string | null
          address: string | null
          boarding_status: string | null
          created_at: string
          current_grade: string | null
          dexterity: string | null
          dob: string | null
          doctor_contact: string | null
          doctor_name: string | null
          emergency_name: string | null
          emergency_phone: string | null
          first_name: string
          gender: string | null
          home_language: string | null
          id: string
          id_number: string
          learner_cell: string | null
          learner_email: string | null
          medical_aid: string | null
          medical_aid_number: string | null
          medical_conditions: string | null
          override_fee_block: boolean | null
          religion: string | null
          social_grant: string | null
          student_id: string | null
          surname: string
          transport: string | null
          updated_at: string
        }
        Insert: {
          account_no?: string | null
          address?: string | null
          boarding_status?: string | null
          created_at?: string
          current_grade?: string | null
          dexterity?: string | null
          dob?: string | null
          doctor_contact?: string | null
          doctor_name?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          first_name: string
          gender?: string | null
          home_language?: string | null
          id?: string
          id_number: string
          learner_cell?: string | null
          learner_email?: string | null
          medical_aid?: string | null
          medical_aid_number?: string | null
          medical_conditions?: string | null
          override_fee_block?: boolean | null
          religion?: string | null
          social_grant?: string | null
          student_id?: string | null
          surname: string
          transport?: string | null
          updated_at?: string
        }
        Update: {
          account_no?: string | null
          address?: string | null
          boarding_status?: string | null
          created_at?: string
          current_grade?: string | null
          dexterity?: string | null
          dob?: string | null
          doctor_contact?: string | null
          doctor_name?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          first_name?: string
          gender?: string | null
          home_language?: string | null
          id?: string
          id_number?: string
          learner_cell?: string | null
          learner_email?: string | null
          medical_aid?: string | null
          medical_aid_number?: string | null
          medical_conditions?: string | null
          override_fee_block?: boolean | null
          religion?: string | null
          social_grant?: string | null
          student_id?: string | null
          surname?: string
          transport?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrolled_learners_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvps: {
        Row: {
          created_at: string
          event_id: string
          id: string
          response: Database["public"]["Enums"]["rsvp_status"]
          user_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          response: Database["public"]["Enums"]["rsvp_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          response?: Database["public"]["Enums"]["rsvp_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          class_id: string | null
          created_at: string
          created_by: string | null
          description: string
          ends_at: string | null
          id: string
          location: string | null
          starts_at: string
          title: string
          updated_at: string
        }
        Insert: {
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          ends_at?: string | null
          id?: string
          location?: string | null
          starts_at: string
          title: string
          updated_at?: string
        }
        Update: {
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          ends_at?: string | null
          id?: string
          location?: string | null
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      extra_lesson_students: {
        Row: {
          created_at: string
          id: string
          lesson_id: string
          student_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lesson_id: string
          student_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lesson_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_lesson_students_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "extra_lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      extra_lessons: {
        Row: {
          created_at: string
          end_time: string
          id: string
          lesson_date: string
          location: string | null
          notes: string | null
          start_time: string
          subject_id: string | null
          teacher_id: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          end_time: string
          id?: string
          lesson_date?: string
          location?: string | null
          notes?: string | null
          start_time: string
          subject_id?: string | null
          teacher_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_time?: string
          id?: string
          lesson_date?: string
          location?: string | null
          notes?: string | null
          start_time?: string
          subject_id?: string | null
          teacher_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      fee_payments: {
        Row: {
          account_no: string | null
          amount: number
          created_at: string
          enrolled_learner_id: string
          gateway: string | null
          gateway_reference: string | null
          gateway_status: string | null
          id: string
          method: string
          note: string | null
          payment_date: string
          recorded_by: string | null
          recorded_by_name: string | null
          reference: string | null
          refund_of: string | null
          student_id: string | null
        }
        Insert: {
          account_no?: string | null
          amount: number
          created_at?: string
          enrolled_learner_id: string
          gateway?: string | null
          gateway_reference?: string | null
          gateway_status?: string | null
          id?: string
          method: string
          note?: string | null
          payment_date?: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          reference?: string | null
          refund_of?: string | null
          student_id?: string | null
        }
        Update: {
          account_no?: string | null
          amount?: number
          created_at?: string
          enrolled_learner_id?: string
          gateway?: string | null
          gateway_reference?: string | null
          gateway_status?: string | null
          id?: string
          method?: string
          note?: string | null
          payment_date?: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          reference?: string | null
          refund_of?: string | null
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fee_payments_enrolled_learner_id_fkey"
            columns: ["enrolled_learner_id"]
            isOneToOne: false
            referencedRelation: "enrolled_learners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_payments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_payments_refund_of_fkey"
            columns: ["refund_of"]
            isOneToOne: false
            referencedRelation: "fee_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      intercom_messages: {
        Row: {
          audio_path: string | null
          body: string | null
          created_at: string
          id: string
          kind: string
          read_at: string | null
          recipient_id: string | null
          sender_id: string
        }
        Insert: {
          audio_path?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          read_at?: string | null
          recipient_id?: string | null
          sender_id: string
        }
        Update: {
          audio_path?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          read_at?: string | null
          recipient_id?: string | null
          sender_id?: string
        }
        Relationships: []
      }
      languages: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      late_comers: {
        Row: {
          arrival_time: string
          created_at: string
          id: string
          incident_date: string
          prefect_id: string
          reason: string | null
          student_id: string
          updated_at: string
        }
        Insert: {
          arrival_time: string
          created_at?: string
          id?: string
          incident_date?: string
          prefect_id: string
          reason?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          arrival_time?: string
          created_at?: string
          id?: string
          incident_date?: string
          prefect_id?: string
          reason?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      learner_balances: {
        Row: {
          account_no: string
          as_of_date: string
          balance: number
          class_name: string | null
          created_at: string
          enrolled_learner_id: string | null
          first_name: string
          grade: string
          id: string
          id_number: string | null
          source_file: string | null
          surname: string
          total_owing: number
          total_paid: number
          updated_at: string
        }
        Insert: {
          account_no: string
          as_of_date?: string
          balance?: number
          class_name?: string | null
          created_at?: string
          enrolled_learner_id?: string | null
          first_name: string
          grade: string
          id?: string
          id_number?: string | null
          source_file?: string | null
          surname: string
          total_owing?: number
          total_paid?: number
          updated_at?: string
        }
        Update: {
          account_no?: string
          as_of_date?: string
          balance?: number
          class_name?: string | null
          created_at?: string
          enrolled_learner_id?: string | null
          first_name?: string
          grade?: string
          id?: string
          id_number?: string | null
          source_file?: string | null
          surname?: string
          total_owing?: number
          total_paid?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learner_balances_enrolled_learner_id_fkey"
            columns: ["enrolled_learner_id"]
            isOneToOne: false
            referencedRelation: "enrolled_learners"
            referencedColumns: ["id"]
          },
        ]
      }
      learner_group_members: {
        Row: {
          created_at: string
          group_id: string
          id: string
          student_id: string
        }
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          student_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learner_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "learner_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      learner_groups: {
        Row: {
          created_at: string
          id: string
          name: string
          teacher_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      learner_logs: {
        Row: {
          category: string
          class_id: string
          created_at: string
          description: string
          id: string
          incident_date: string
          student_id: string
          teacher_id: string
          updated_at: string
        }
        Insert: {
          category?: string
          class_id: string
          created_at?: string
          description: string
          id?: string
          incident_date?: string
          student_id: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          category?: string
          class_id?: string
          created_at?: string
          description?: string
          id?: string
          incident_date?: string
          student_id?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      meetings: {
        Row: {
          created_at: string
          created_by: string | null
          duration_minutes: number
          id: string
          notes: string | null
          parent_id: string
          scheduled_at: string
          status: Database["public"]["Enums"]["meeting_status"]
          student_id: string
          teacher_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          duration_minutes?: number
          id?: string
          notes?: string | null
          parent_id: string
          scheduled_at: string
          status?: Database["public"]["Enums"]["meeting_status"]
          student_id: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          duration_minutes?: number
          id?: string
          notes?: string | null
          parent_id?: string
          scheduled_at?: string
          status?: Database["public"]["Enums"]["meeting_status"]
          student_id?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          attachment_url: string | null
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string | null
        }
        Insert: {
          attachment_url?: string | null
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id?: string | null
        }
        Update: {
          attachment_url?: string | null
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          link: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          link?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          link?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      parent_link_requests: {
        Row: {
          created_at: string
          decision_channel: string | null
          evidence_phone: string | null
          evidence_student_number: string | null
          id: string
          learner_name: string | null
          otp_attempts: number
          otp_expires_at: string | null
          otp_hash: string | null
          otp_sent_at: string | null
          parent_id: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          student_id: string
          verified_at: string | null
        }
        Insert: {
          created_at?: string
          decision_channel?: string | null
          evidence_phone?: string | null
          evidence_student_number?: string | null
          id?: string
          learner_name?: string | null
          otp_attempts?: number
          otp_expires_at?: string | null
          otp_hash?: string | null
          otp_sent_at?: string | null
          parent_id: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          student_id: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          decision_channel?: string | null
          evidence_phone?: string | null
          evidence_student_number?: string | null
          id?: string
          learner_name?: string | null
          otp_attempts?: number
          otp_expires_at?: string | null
          otp_hash?: string | null
          otp_sent_at?: string | null
          parent_id?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          student_id?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "parent_link_requests_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parent_link_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parent_link_requests_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      parent_students: {
        Row: {
          created_at: string
          parent_id: string
          student_id: string
        }
        Insert: {
          created_at?: string
          parent_id: string
          student_id: string
        }
        Update: {
          created_at?: string
          parent_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parent_students_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parent_students_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      periods: {
        Row: {
          created_at: string
          end_time: string | null
          id: string
          is_roll_call: boolean
          name: string
          sort_order: number
          start_time: string | null
        }
        Insert: {
          created_at?: string
          end_time?: string | null
          id?: string
          is_roll_call?: boolean
          name: string
          sort_order?: number
          start_time?: string | null
        }
        Update: {
          created_at?: string
          end_time?: string | null
          id?: string
          is_roll_call?: boolean
          name?: string
          sort_order?: number
          start_time?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_status: string
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          gender: string | null
          id: string
          login_count: number
          must_change_password: boolean
          phone: string | null
          prefect_title: string | null
          role: Database["public"]["Enums"]["app_role"] | null
          staff_type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          gender?: string | null
          id?: string
          login_count?: number
          must_change_password?: boolean
          phone?: string | null
          prefect_title?: string | null
          role?: Database["public"]["Enums"]["app_role"] | null
          staff_type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          gender?: string | null
          id?: string
          login_count?: number
          must_change_password?: boolean
          phone?: string | null
          prefect_title?: string | null
          role?: Database["public"]["Enums"]["app_role"] | null
          staff_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      registrations: {
        Row: {
          created_at: string
          docx_path: string | null
          form_data: Json
          id: string
          reference_number: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          docx_path?: string | null
          form_data?: Json
          id?: string
          reference_number: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          docx_path?: string | null
          form_data?: Json
          id?: string
          reference_number?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      school_geofence: {
        Row: {
          allow_multiple_checkins: boolean
          auto_checkout_enabled: boolean
          auto_checkout_time: string | null
          created_at: string
          id: string
          is_active: boolean
          latitude: number
          longitude: number
          name: string
          radius_meters: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allow_multiple_checkins?: boolean
          auto_checkout_enabled?: boolean
          auto_checkout_time?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          latitude: number
          longitude: number
          name?: string
          radius_meters?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allow_multiple_checkins?: boolean
          auto_checkout_enabled?: boolean
          auto_checkout_time?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          latitude?: number
          longitude?: number
          name?: string
          radius_meters?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      school_payment_details: {
        Row: {
          account_name: string
          account_number: string
          account_type: string | null
          bank_name: string
          branch_code: string | null
          id: boolean
          instructions: string | null
          published: boolean
          swift: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          account_name: string
          account_number: string
          account_type?: string | null
          bank_name: string
          branch_code?: string | null
          id?: boolean
          instructions?: string | null
          published?: boolean
          swift?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_name?: string
          account_number?: string
          account_type?: string | null
          bank_name?: string
          branch_code?: string | null
          id?: boolean
          instructions?: string | null
          published?: boolean
          swift?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_payment_details_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_log: {
        Row: {
          application_id: string | null
          created_at: string
          error_details: string | null
          external_message_id: string | null
          id: string
          message: string
          phone_number: string
          reference_number: string | null
          sms_type: string
          status: string
          updated_at: string
        }
        Insert: {
          application_id?: string | null
          created_at?: string
          error_details?: string | null
          external_message_id?: string | null
          id?: string
          message: string
          phone_number: string
          reference_number?: string | null
          sms_type: string
          status?: string
          updated_at?: string
        }
        Update: {
          application_id?: string | null
          created_at?: string
          error_details?: string | null
          external_message_id?: string | null
          id?: string
          message?: string
          phone_number?: string
          reference_number?: string | null
          sms_type?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sms_log_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_logs: {
        Row: {
          channel: string
          created_at: string
          id: string
          kind: string
          message: string | null
          phone: string | null
          sent_date: string
          student_id: string
          teacher_id: string | null
        }
        Insert: {
          channel?: string
          created_at?: string
          id?: string
          kind?: string
          message?: string | null
          phone?: string | null
          sent_date?: string
          student_id: string
          teacher_id?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          id?: string
          kind?: string
          message?: string | null
          phone?: string | null
          sent_date?: string
          student_id?: string
          teacher_id?: string | null
        }
        Relationships: []
      }
      sms_templates: {
        Row: {
          created_at: string
          description: string | null
          id: string
          sms_type: string
          template_text: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          sms_type: string
          template_text: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          sms_type?: string
          template_text?: string
          updated_at?: string
        }
        Relationships: []
      }
      staff_absences: {
        Row: {
          attendance_date: string
          comment: string | null
          created_at: string
          id: string
          marked_by: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          attendance_date?: string
          comment?: string | null
          created_at?: string
          id?: string
          marked_by?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          attendance_date?: string
          comment?: string | null
          created_at?: string
          id?: string
          marked_by?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      staff_attendance: {
        Row: {
          admin_comment: string | null
          attendance_date: string
          auto_checked_out: boolean
          check_in_at: string
          check_in_distance_m: number | null
          check_in_ip: string | null
          check_in_latitude: number
          check_in_longitude: number
          check_in_reason: string | null
          check_in_signature: string | null
          check_out_at: string | null
          check_out_distance_m: number | null
          check_out_latitude: number | null
          check_out_longitude: number | null
          check_out_signature: string | null
          created_at: string
          device_id: string | null
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_comment?: string | null
          attendance_date?: string
          auto_checked_out?: boolean
          check_in_at?: string
          check_in_distance_m?: number | null
          check_in_ip?: string | null
          check_in_latitude: number
          check_in_longitude: number
          check_in_reason?: string | null
          check_in_signature?: string | null
          check_out_at?: string | null
          check_out_distance_m?: number | null
          check_out_latitude?: number | null
          check_out_longitude?: number | null
          check_out_signature?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_comment?: string | null
          attendance_date?: string
          auto_checked_out?: boolean
          check_in_at?: string
          check_in_distance_m?: number | null
          check_in_ip?: string | null
          check_in_latitude?: number
          check_in_longitude?: number
          check_in_reason?: string | null
          check_in_signature?: string | null
          check_out_at?: string | null
          check_out_distance_m?: number | null
          check_out_latitude?: number | null
          check_out_longitude?: number | null
          check_out_signature?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      staff_attendance_anomalies: {
        Row: {
          anomaly_type: string
          attendance_ids: string[]
          created_at: string
          device_id: string | null
          id: string
          ip: string | null
          notes: string | null
          resolved: boolean
          resolved_at: string | null
          resolved_by: string | null
          user_ids: string[]
          window_end: string
          window_start: string
        }
        Insert: {
          anomaly_type: string
          attendance_ids: string[]
          created_at?: string
          device_id?: string | null
          id?: string
          ip?: string | null
          notes?: string | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          user_ids: string[]
          window_end: string
          window_start: string
        }
        Update: {
          anomaly_type?: string
          attendance_ids?: string[]
          created_at?: string
          device_id?: string | null
          id?: string
          ip?: string | null
          notes?: string | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          user_ids?: string[]
          window_end?: string
          window_start?: string
        }
        Relationships: []
      }
      staff_devices: {
        Row: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          created_at: string
          device_id: string
          first_seen_at: string
          id: string
          label: string | null
          last_seen_at: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          device_id: string
          first_seen_at?: string
          id?: string
          label?: string | null
          last_seen_at?: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          device_id?: string
          first_seen_at?: string
          id?: string
          label?: string | null
          last_seen_at?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      student_languages: {
        Row: {
          created_at: string
          id: string
          language_id: string
          language_type: string
          student_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          language_id: string
          language_type?: string
          student_id: string
        }
        Update: {
          created_at?: string
          id?: string
          language_id?: string
          language_type?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_languages_language_id_fkey"
            columns: ["language_id"]
            isOneToOne: false
            referencedRelation: "languages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_languages_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_subjects: {
        Row: {
          created_at: string
          id: string
          student_id: string
          subject_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          student_id: string
          subject_id: string
        }
        Update: {
          created_at?: string
          id?: string
          student_id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_subjects_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_subjects_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          class_id: string | null
          created_at: string
          date_of_birth: string | null
          first_name: string
          full_name: string | null
          graduated_at: string | null
          id: string
          last_name: string
          parent_phone: string | null
          promoted_at: string | null
          status: string
          student_number: string
          updated_at: string
        }
        Insert: {
          class_id?: string | null
          created_at?: string
          date_of_birth?: string | null
          first_name: string
          full_name?: string | null
          graduated_at?: string | null
          id?: string
          last_name: string
          parent_phone?: string | null
          promoted_at?: string | null
          status?: string
          student_number: string
          updated_at?: string
        }
        Update: {
          class_id?: string | null
          created_at?: string
          date_of_birth?: string | null
          first_name?: string
          full_name?: string | null
          graduated_at?: string | null
          id?: string
          last_name?: string
          parent_phone?: string | null
          promoted_at?: string | null
          status?: string
          student_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      student_promotions: {
        Row: {
          academic_year: string | null
          from_class_id: string | null
          from_status: string
          id: string
          notes: string | null
          promoted_at: string
          promoted_by: string | null
          student_id: string
          to_class_id: string | null
          to_status: string
        }
        Insert: {
          academic_year?: string | null
          from_class_id?: string | null
          from_status?: string
          id?: string
          notes?: string | null
          promoted_at?: string
          promoted_by?: string | null
          student_id: string
          to_class_id?: string | null
          to_status?: string
        }
        Update: {
          academic_year?: string | null
          from_class_id?: string | null
          from_status?: string
          id?: string
          notes?: string | null
          promoted_at?: string
          promoted_by?: string | null
          student_id?: string
          to_class_id?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_promotions_from_class_id_fkey"
            columns: ["from_class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_promotions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_promotions_to_class_id_fkey"
            columns: ["to_class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      timetable_entries: {
        Row: {
          class_id: string
          created_at: string
          id: string
          period_id: string
          subject_id: string
          teacher_id: string
          weekday: number
        }
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          period_id: string
          subject_id: string
          teacher_id: string
          weekday: number
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          period_id?: string
          subject_id?: string
          teacher_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "timetable_entries_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timetable_entries_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timetable_entries_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      uniform_logs: {
        Row: {
          created_at: string
          description: string
          id: string
          incident_date: string
          prefect_id: string
          student_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description: string
          id?: string
          incident_date?: string
          prefect_id: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          incident_date?: string
          prefect_id?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      attendance: {
        Row: {
          absent_at_roll_call: boolean | null
          attendance_date: string | null
          class_id: string | null
          created_at: string | null
          id: string | null
          missed_periods: string | null
          notes: string | null
          periods_attended: number | null
          periods_recorded: number | null
          recorded_by: string | null
          status: Database["public"]["Enums"]["attendance_status"] | null
          student_id: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      learner_fees_current: {
        Row: {
          account_no: string | null
          as_of_date: string | null
          balance: number | null
          class_name: string | null
          enrolled_learner_id: string | null
          first_name: string | null
          grade: string | null
          id: string | null
          id_number: string | null
          source_file: string | null
          surname: string | null
          total_owing: number | null
          total_paid: number | null
        }
        Relationships: [
          {
            foreignKeyName: "learner_balances_enrolled_learner_id_fkey"
            columns: ["enrolled_learner_id"]
            isOneToOne: false
            referencedRelation: "enrolled_learners"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      attach_application_document: {
        Args: {
          _doc_key: string
          _reference_number: string
          _storage_path: string
        }
        Returns: Json
      }
      capture_fee_payment: {
        Args: { p_account_no: string; p_amount: number; p_notes?: string }
        Returns: Json
      }
      check_admin_whitelist: { Args: { _email: string }; Returns: boolean }
      check_ces_account: { Args: { _email: string }; Returns: boolean }
      check_duplicate_application: {
        Args: { _id_number: string }
        Returns: Json
      }
      create_ces_account: {
        Args: { p_email: string; p_name: string; p_password: string }
        Returns: Json
      }
      create_referral: {
        Args: {
          p_learner: Json
          p_parent1: Json
          p_parent2?: Json
          p_referral: Json
          p_siblings?: Json
        }
        Returns: Json
      }
      decide_parent_link_request: {
        Args: { decision: string; reason?: string; request_id: string }
        Returns: undefined
      }
      delete_application_draft: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      delete_ces_account: { Args: { p_account_id: string }; Returns: Json }
      find_learners_by_phone: {
        Args: { phone: string }
        Returns: {
          class_name: string
          full_name: string
          student_id: string
          student_number: string
        }[]
      }
      get_application_by_id_number: {
        Args: { _id_number: string }
        Returns: Json
      }
      get_reference_number: { Args: { _app_id: string }; Returns: string }
      get_whitelist_with_roles: { Args: never; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      haversine_m: {
        Args: { lat1: number; lat2: number; lon1: number; lon2: number }
        Returns: number
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      promote_students: {
        Args: { p_academic_year?: string | null; p_promotions: Json }
        Returns: Json
      }
      is_ces: { Args: { _user_id: string }; Returns: boolean }
      is_clerk: { Args: { _user_id: string }; Returns: boolean }
      is_prefect_leader: { Args: { _user_id: string }; Returns: boolean }
      is_teacher_of_class: {
        Args: { _class_id: string; _user_id: string }
        Returns: boolean
      }
      is_teacher_of_student: {
        Args: { p_student: string; p_user: string }
        Returns: boolean
      }
      linked_student_ids: { Args: { p_parent: string }; Returns: string[] }
      load_application_draft: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      lookup_application_for_registration: {
        Args: { p_ref: string }
        Returns: Json
      }
      lookup_application_status: {
        Args: { _reference_number: string }
        Returns: Json
      }
      mark_password_changed: { Args: never; Returns: undefined }
      normalise_sa_phone: { Args: { raw: string }; Returns: string }
      parent_fee_balances: {
        Args: never
        Returns: {
          as_of_date: string
          balance: number
          class_name: string
          full_name: string
          student_id: string
          total_owing: number
          total_paid: number
        }[]
      }
      parent_fee_instructions: { Args: never; Returns: Json }
      record_fee_payment: {
        Args: {
          p_account_no: string
          p_amount: number
          p_gateway?: string
          p_gateway_reference?: string
          p_method: string
          p_notes?: string
          p_payment_date?: string
          p_recorded_by?: string
          p_recorded_by_name?: string
          p_reference?: string
        }
        Returns: Json
      }
      record_login: {
        Args: never
        Returns: {
          login_count: number
          must_change_password: boolean
        }[]
      }
      refresh_learner_balances: {
        Args: { p_rows: Json; p_snapshot_date?: string }
        Returns: Json
      }
      report_absence: {
        Args: { p_reason: string; p_report_date: string; p_student_id: string }
        Returns: {
          created_at: string
          id: string
          parent_id: string
          reason: string
          report_date: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          student_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "absence_reports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resubmit_application_by_reference: {
        Args: { _reference_number: string }
        Returns: Json
      }
      review_absence_report: {
        Args: { p_report_id: string; p_status: string }
        Returns: undefined
      }
      save_application_draft: {
        Args: { _id: string; _mode: string; _payload: Json; _token: string }
        Returns: Json
      }
      set_user_role: {
        Args: {
          p_email: string
          p_role: Database["public"]["Enums"]["app_role"]
        }
        Returns: undefined
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      start_parent_link_verification: {
        Args: {
          acting_user: string
          claimed_phone: string
          target_student: string
        }
        Returns: {
          code: string
          destination: string
          expires_at: string
          masked_number: string
          request_id: string
        }[]
      }
      toggle_fee_block_override: {
        Args: { p_enrolled_learner_id: string; p_override: boolean }
        Returns: undefined
      }
      update_application_submission: {
        Args: {
          _app_id: string
          _declaration: boolean
          _file_paths: Json
          _flag_reasons: string[]
          _learner: Json
          _parent1: Json
          _parent2: Json
          _siblings: Json
          _status: string
        }
        Returns: Json
      }
      verify_enrolled_learner: {
        Args: { _id_number: string; _surname: string }
        Returns: Json
      }
      verify_parent_link_code: {
        Args: { code: string; target_request: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "user"
        | "clerk"
        | "ces"
        | "teacher"
        | "prefect"
        | "parent"
      app_status: "standard" | "flagged" | "verified" | "approved" | "rejected"
      attendance_status: "present" | "absent" | "late" | "excused"
      meeting_status:
        | "requested"
        | "confirmed"
        | "declined"
        | "cancelled"
        | "completed"
      risk_level: "low" | "medium" | "high" | "critical"
      rsvp_status: "going" | "maybe" | "not_going"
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
    Enums: {
      app_role: [
        "admin",
        "user",
        "clerk",
        "ces",
        "teacher",
        "prefect",
        "parent",
      ],
      app_status: ["standard", "flagged", "verified", "approved", "rejected"],
      attendance_status: ["present", "absent", "late", "excused"],
      meeting_status: [
        "requested",
        "confirmed",
        "declined",
        "cancelled",
        "completed",
      ],
      risk_level: ["low", "medium", "high", "critical"],
      rsvp_status: ["going", "maybe", "not_going"],
    },
  },
} as const
