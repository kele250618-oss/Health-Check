export type BatchCreateRequestLike = {
  name: string
  term: string
  ruleSetId: number
}

export type ExemptionReviewPayload = {
  approved: boolean
  comment?: string
}
