// Common API response wrapper
export interface UCApiResponse<T = unknown> {
  status: string;
  data?: T;
  error?: {
    message: string;
    code?: string;
  };
}

// Journey types
export interface Package {
  id: string;
  quantity: number;
  variantOptions?: Record<string, string>[];
  categoryKey?: string;
}

export interface NavigationStackEntry {
  groupId: string;
  [key: string]: unknown;
}

// Tool input types
export interface InitiateJourneyInput {
  cityKey: string;
  categoryKey: string;
  lat: number;
  lng: number;
  addressId?: string;
  placeId?: string;
}

export interface GetRatingsInput {
  category: string;
  country: string;
  variants: string[];
  lat: number;
  lng: number;
  packageId: string;
  cityKey: string;
}

export interface UpdateJourneyInput {
  currentGroupId: string;
  fjId: string;
  packages: Package[];
}

export interface GetNextGroupInput {
  draftOrderId: string;
  currentGroupId: string;
  cityKey: string;
}

export interface LoadGroupInput {
  draftOrderId: string;
  currentGroupId: string;
  cityKey: string;
  navigationStack?: NavigationStackEntry[];
}

export interface GetSlotsInput {
  cityKey: string;
  categoryKey: string;
  draftOrderId: string;
  groupId: string;
}

export interface UpdateSlotInput {
  draftOrderId: string;
  groupId: string;
  bookingStartTime: string;
  categoryKey: string;
  hubId?: string;
}

export interface GetCouponsInput {
  draftOrderId: string;
  applicationStage?: string;
}

export interface GetPaymentOptionsInput {
  cityKey: string;
  categoryKey: string;
  amount: number;
  draftOrderId: string;
}

export interface GetAddressInput {
  draftOrderId: string;
}

export interface GetPersistentCartInput {
  cityKey: string;
  countryKey: string;
  lat: number;
  lng: number;
  placeId?: string;
  addressId?: string;
}
