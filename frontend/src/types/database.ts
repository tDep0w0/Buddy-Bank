
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "debt": {
                  Row: {
                    "amount": number,"borrower_id": string,"created_at": string,"group_id": string,"id": string,"is_paid": boolean,"lender_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"borrower_id": string,"created_at"?: string,"group_id": string,"id"?: string,"is_paid"?: boolean,"lender_id": string
                  }
                  Update: {
                    "amount"?: number,"borrower_id"?: string,"created_at"?: string,"group_id"?: string,"id"?: string,"is_paid"?: boolean,"lender_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debts_borrower_id_fkey"
      columns: ["borrower_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debts_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "group"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debts_lender_id_fkey"
      columns: ["lender_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"expense": {
                  Row: {
                    "allocation_rule": Json | null,"amount": number,"category": Database["public"]['Enums']["expense_category"],"created_at": string,"created_by": string | null,"description": string | null,"group_id": string,"id": string,"merchant": string | null,"occurred_on": string | null,"payer_id": string,"receipt_image_url": string | null,"receipt_summary": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allocation_rule"?: Json | null,"amount": number,"category"?: Database["public"]['Enums']["expense_category"],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"group_id": string,"id"?: string,"merchant"?: string | null,"occurred_on"?: string | null,"payer_id": string,"receipt_image_url"?: string | null,"receipt_summary"?: Json | null
                  }
                  Update: {
                    "allocation_rule"?: Json | null,"amount"?: number,"category"?: Database["public"]['Enums']["expense_category"],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"group_id"?: string,"id"?: string,"merchant"?: string | null,"occurred_on"?: string | null,"payer_id"?: string,"receipt_image_url"?: string | null,"receipt_summary"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "group"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_payer_id_fkey"
      columns: ["payer_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_create_request": {
                  Row: {
                    "actor_id": string,"created_at": string,"payload_hash": string,"request_id": string,"response": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"created_at"?: string,"payload_hash": string,"request_id": string,"response": NonNullable<Json>
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"payload_hash"?: string,"request_id"?: string,"response"?: NonNullable<Json>
                  }
                  Relationships: [

                  ]
                },"expense_payer": {
                  Row: {
                    "amount": number,"expense_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"expense_id": string,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"expense_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_payer_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expense"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_payer_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_refund": {
                  Row: {
                    "actor_id": string,"amount": number,"created_at": string,"expense_id": string,"id": string,"note": string | null,"occurred_on": string,"payload_hash": string,"request_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"amount": number,"created_at"?: string,"expense_id": string,"id"?: string,"note"?: string | null,"occurred_on": string,"payload_hash": string,"request_id": string
                  }
                  Update: {
                    "actor_id"?: string,"amount"?: number,"created_at"?: string,"expense_id"?: string,"id"?: string,"note"?: string | null,"occurred_on"?: string,"payload_hash"?: string,"request_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_refund_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_refund_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expense"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_refund_allocation": {
                  Row: {
                    "amount": number,"recipient": boolean,"refund_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"recipient": boolean,"refund_id": string,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"recipient"?: boolean,"refund_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_refund_allocation_refund_id_fkey"
      columns: ["refund_id"]
isOneToOne: false
      referencedRelation: "expense_refund"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_refund_allocation_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_split": {
                  Row: {
                    "amount": number,"created_at": string,"expense_id": string,"id": string,"receipt_item_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"expense_id": string,"id"?: string,"receipt_item_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"expense_id"?: string,"id"?: string,"receipt_item_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_split_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expense"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_split_receipt_item_id_fkey"
      columns: ["receipt_item_id"]
isOneToOne: false
      referencedRelation: "receipt_item"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_splits_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"financial_activity": {
                  Row: {
                    "actor_id": string | null,"amount": number | null,"created_at": string,"dedupe_key": string,"event_type": string,"group_id": string,"id": string,"metadata": NonNullable<Json>,"occurred_on": string | null,"subject_id": string,"subject_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"amount"?: number | null,"created_at"?: string,"dedupe_key": string,"event_type": string,"group_id": string,"id"?: string,"metadata"?: NonNullable<Json>,"occurred_on"?: string | null,"subject_id": string,"subject_type": string
                  }
                  Update: {
                    "actor_id"?: string | null,"amount"?: number | null,"created_at"?: string,"dedupe_key"?: string,"event_type"?: string,"group_id"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"occurred_on"?: string | null,"subject_id"?: string,"subject_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_activity_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_activity_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "group"
      referencedColumns: ["id"]
    }
                  ]
                },"friend": {
                  Row: {
                    "user1_id": string,"user2_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "user1_id": string,"user2_id": string
                  }
                  Update: {
                    "user1_id"?: string,"user2_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Friends_user1_id_fkey"
      columns: ["user1_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Friends_user2_id_fkey"
      columns: ["user2_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"friend_request": {
                  Row: {
                    "created_at": string,"id": string,"idempotency_key": string | null,"receiver_id": string,"resolved_at": string | null,"resolved_by": string | null,"sender_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"receiver_id": string,"resolved_at"?: string | null,"resolved_by"?: string | null,"sender_id": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"receiver_id"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"sender_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friend_request_receiver_id_fkey"
      columns: ["receiver_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friend_request_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"group": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"direct_pair_high": string | null,"direct_pair_low": string | null,"id": string,"image_url": string | null,"name": string,"owner_active": boolean | null,"owner_id": string | null,"ownership_unresolved": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"direct_pair_high"?: string | null,"direct_pair_low"?: string | null,"id": string,"image_url"?: string | null,"name": string,"owner_active"?: never,"owner_id"?: string | null,"ownership_unresolved"?: boolean
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"direct_pair_high"?: string | null,"direct_pair_low"?: string | null,"id"?: string,"image_url"?: string | null,"name"?: string,"owner_active"?: never,"owner_id"?: string | null,"ownership_unresolved"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_active_owner_fkey"
      columns: ["id","owner_id","owner_active"]
isOneToOne: false
      referencedRelation: "user_group"
      referencedColumns: ["group_id","user_id","active"]
    }
                  ]
                },"group_invitation": {
                  Row: {
                    "created_at": string,"group_id": string,"id": string,"invitee_id": string,"inviter_id": string,"resolved_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"id"?: string,"invitee_id": string,"inviter_id": string,"resolved_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"id"?: string,"invitee_id"?: string,"inviter_id"?: string,"resolved_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_invitation_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "group"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_invitation_invitee_id_fkey"
      columns: ["invitee_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_invitation_inviter_id_fkey"
      columns: ["inviter_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"receipt_item": {
                  Row: {
                    "allocation_rule": Json | null,"created_at": string,"expense_id": string,"id": string,"line_detail": Json | null,"name": string,"price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "allocation_rule"?: Json | null,"created_at"?: string,"expense_id": string,"id"?: string,"line_detail"?: Json | null,"name": string,"price": number
                  }
                  Update: {
                    "allocation_rule"?: Json | null,"created_at"?: string,"expense_id"?: string,"id"?: string,"line_detail"?: Json | null,"name"?: string,"price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipt_items_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expense"
      referencedColumns: ["id"]
    }
                  ]
                },"settlement": {
                  Row: {
                    "amount": number,"borrower_id": string,"cancelled_at": string | null,"cancelled_by": string | null,"confirmed_at": string | null,"confirmed_by": string | null,"created_at": string,"disputed_at": string | null,"disputed_by": string | null,"financial_effect_applied": boolean,"group_id": string,"id": string,"idempotency_key": string,"lender_id": string,"note": string | null,"occurred_on": string | null,"payment_method": string | null,"recorded_by": string,"reversal_correction_id": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"borrower_id": string,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"disputed_at"?: string | null,"disputed_by"?: string | null,"financial_effect_applied"?: boolean,"group_id": string,"id"?: string,"idempotency_key": string,"lender_id": string,"note"?: string | null,"occurred_on"?: string | null,"payment_method"?: string | null,"recorded_by": string,"reversal_correction_id"?: string | null,"status"?: string
                  }
                  Update: {
                    "amount"?: number,"borrower_id"?: string,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"confirmed_at"?: string | null,"confirmed_by"?: string | null,"created_at"?: string,"disputed_at"?: string | null,"disputed_by"?: string | null,"financial_effect_applied"?: boolean,"group_id"?: string,"id"?: string,"idempotency_key"?: string,"lender_id"?: string,"note"?: string | null,"occurred_on"?: string | null,"payment_method"?: string | null,"recorded_by"?: string,"reversal_correction_id"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlement_borrower_id_fkey"
      columns: ["borrower_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "group"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_lender_id_fkey"
      columns: ["lender_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                },"settlement_correction": {
                  Row: {
                    "amount": number,"approver_id": string | null,"created_at": string,"group_id": string,"id": string,"idempotency_key": string,"reason": string,"requester_id": string,"resolved_at": string | null,"settlement_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"approver_id"?: string | null,"created_at"?: string,"group_id": string,"id"?: string,"idempotency_key": string,"reason": string,"requester_id": string,"resolved_at"?: string | null,"settlement_id": string,"status"?: string
                  }
                  Update: {
                    "amount"?: number,"approver_id"?: string | null,"created_at"?: string,"group_id"?: string,"id"?: string,"idempotency_key"?: string,"reason"?: string,"requester_id"?: string,"resolved_at"?: string | null,"settlement_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlement_correction_approver_id_fkey"
      columns: ["approver_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_correction_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "group"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_correction_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_correction_settlement_id_fkey"
      columns: ["settlement_id"]
isOneToOne: false
      referencedRelation: "settlement"
      referencedColumns: ["id"]
    }
                  ]
                },"user": {
                  Row: {
                    "created_at": string,"id": string,"image_url": string | null,"realname": string,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"image_url"?: string | null,"realname": string,"username": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"image_url"?: string | null,"realname"?: string,"username"?: string
                  }
                  Relationships: [

                  ]
                },"user_group": {
                  Row: {
                    "active": boolean,"balance": number,"departed_at": string | null,"expense": number,"group_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"balance"?: number,"departed_at"?: string | null,"expense"?: number,"group_id": string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"balance"?: number,"departed_at"?: string | null,"expense"?: number,"group_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_group_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "group"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_group_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_friend_request":
{ Args: { "p_sender_id": string }; Returns: string
                           } |
{ Args: { "p_sender_id": string,"p_user_id": string }; Returns: undefined
                           },
"create_group":
{ Args: { "p_creator_id": string,"p_image_url": string,"p_member_ids": (string)[],"p_name": string }; Returns: string
                           },
"expense_contract_can_read_expense":
{ Args: { "p_expense_id": string }; Returns: boolean
                           },
"expense_contract_group_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"group_has_unresolved_payment":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"member_has_unresolved_finance":
{ Args: { "p_group_id": string,"p_user_id": string }; Returns: boolean
                           },
"update_group":
{ Args: { "p_group_id": string,"p_image_url": string,"p_member_ids": (string)[],"p_name": string,"p_user_id": string }; Returns: string
                           }
          }
          Enums: {
            "expense_category": "general"|"fd"|"transport"|"shopping"|"entertainment"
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
  "public": {
          Enums: {
            "expense_category": ["general", "fd", "transport", "shopping", "entertainment"]
          }
        }
} as const
