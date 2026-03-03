/**
 * DTO for user profile responses.
 */
export interface UserProfileDto {
    id: string;
    firebaseUid: string;
    name: string;
    email: string;
    avatarUrl?: string;
    phone?: string;
    isFounder: boolean;
    createdAt: Date;
    updatedAt: Date;
}
