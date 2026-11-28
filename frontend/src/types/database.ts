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
      debt: {
        Row: {
          amount: number
          borrower_id: string
          created_at: string
          group_id: string
          is_paid: boolean
          lender_id: string
        }
        Insert: {
          amount: number
          borrower_id: string
          created_at?: string
          group_id: string
          is_paid?: boolean
          lender_id: string
        }
        Update: {
          amount?: number
          borrower_id?: string
          created_at?: string
          group_id?: string
          is_paid?: boolean
          lender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debts_borrower_id_fkey"
            columns: ["borrower_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "group"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debts_lender_id_fkey"
            columns: ["lender_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
        ]
      }
      // MANUAL UPDATE — pending `supabase gen types typescript` against the
      // real database after migration 001. created_by is server-owned and is
      // intentionally omitted from Insert/Update so clients cannot set it.
      expense: {
        Row: {
          allocation_rule: Json | null
          merchant: string | null
          receipt_summary: Json | null
          amount: number
          category: Database["public"]["Enums"]["expense_category"]
          created_at: string
          created_by: string | null
          occurred_on: string | null
          description: string | null
          group_id: string
          id: string
          payer_id: string
          receipt_image_url: string | null
        }
        Insert: {
          allocation_rule?: Json | null
          merchant?: string | null
          receipt_summary?: Json | null
          amount: number
          category?: Database["public"]["Enums"]["expense_category"]
          created_at?: string
          description?: string | null
          group_id: string
          id?: string
          payer_id: string
          receipt_image_url?: string | null
        }
        Update: {
          allocation_rule?: Json | null
          merchant?: string | null
          receipt_summary?: Json | null
          amount?: number
          category?: Database["public"]["Enums"]["expense_category"]
          created_at?: string
          description?: string | null
          group_id?: string
          id?: string
          payer_id?: string
          receipt_image_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expense_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "group"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_payer_id_fkey"
            columns: ["payer_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_payer: {
        Row: { expense_id: string; user_id: string; amount: number }
        Insert: { expense_id: string; user_id: string; amount: number }
        Update: { expense_id?: string; user_id?: string; amount?: number }
        Relationships: [
          { foreignKeyName: "expense_payer_expense_id_fkey"; columns: ["expense_id"]; isOneToOne: false; referencedRelation: "expense"; referencedColumns: ["id"] },
          { foreignKeyName: "expense_payer_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "user"; referencedColumns: ["id"] },
        ]
      }
      expense_split: {
        Row: {
          amount: number
          created_at: string
          expense_id: string
          id: string
          receipt_item_id: string | null
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          expense_id: string
          id?: string
          receipt_item_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          expense_id?: string
          id?: string
          receipt_item_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_split_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expense"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_split_receipt_item_id_fkey"
            columns: ["receipt_item_id"]
            isOneToOne: false
            referencedRelation: "receipt_item"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_splits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
        ]
      }
      friend: {
        Row: {
          user1_id: string
          user2_id: string
        }
        Insert: {
          user1_id: string
          user2_id: string
        }
        Update: {
          user1_id?: string
          user2_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "Friends_user1_id_fkey"
            columns: ["user1_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "Friends_user2_id_fkey"
            columns: ["user2_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
        ]
      }
      friend_request: {
        Row: {
          created_at: string
          receiver_id: string
          sender_id: string
        }
        Insert: {
          created_at?: string
          receiver_id: string
          sender_id: string
        }
        Update: {
          created_at?: string
          receiver_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_request_receiver_id_fkey"
            columns: ["receiver_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friend_request_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
        ]
      }
      group: {
        Row: {
          archived_at: string | null
          owner_id: string | null
          ownership_unresolved: boolean
          owner_active: boolean
          created_at: string
          id: string
          image_url: string | null
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          name?: string
        }
        Relationships: []
      }
      receipt_item: {
        Row: {
          allocation_rule: Json | null
          line_detail: Json | null
          created_at: string
          expense_id: string
          id: string
          name: string
          price: number
        }
        Insert: {
          allocation_rule?: Json | null
          line_detail?: Json | null
          created_at?: string
          expense_id?: string
          id?: string
          name: string
          price: number
        }
        Update: {
          allocation_rule?: Json | null
          line_detail?: Json | null
          created_at?: string
          expense_id?: string
          id?: string
          name?: string
          price?: number
        }
        Relationships: [
          {
            foreignKeyName: "receipt_items_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expense"
            referencedColumns: ["id"]
          },
        ]
      }
      user: {
        Row: {
          created_at: string
          id: string
          image_url: string | null
          realname: string
          username: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          realname: string
          username: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          realname?: string
          username?: string
        }
        Relationships: []
      }
      user_group: {
        Row: {
          active: boolean
          departed_at: string | null
          role: "admin" | "member"
          balance: number
          expense: number
          group_id: string
          user_id: string
        }
        Insert: {
          balance?: number
          expense?: number
          group_id: string
          user_id: string
        }
        Update: {
          balance?: number
          expense?: number
          group_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_group_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "group"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_group_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_friend_request: {
        Args: { p_sender_id: string; p_user_id: string }
        Returns: undefined
      }
      create_group: {
        Args: {
          p_creator_id: string
          p_image_url: string
          p_member_ids: string[]
          p_name: string
        }
        Returns: string
      }
      update_group: {
        Args: {
          p_group_id: string
          p_image_url: string
          p_member_ids: string[]
          p_name: string
          p_user_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      expense_category:
        | "general"
        | "fd"
        | "transport"
        | "shopping"
        | "entertainment"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      expense_category: [
        "general",
        "fd",
        "transport",
        "shopping",
        "entertainment",
      ],
    },
  },
} as const
