export interface LoxoJob {
  id: string;
  title: string;
  status: string;
}

export interface LoxoCandidate {
  id: string;
  name: string;
  email: string;
  phone: string;
  currentStageId: string;
  currentStageEnteredAt: string;
}

export interface LoxoWorkflowStage {
  id: string;
  name: string;
}

export interface LoxoSavedSearch {
  id: string;
  name: string;
}

export interface LoxoCampaign {
  id: string;
  name: string;
}

export interface LoxoCampaignRecipient {
  candidateId: string;
  sentAt: string | null;
  repliedAt: string | null;
}
