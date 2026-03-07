import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateReviewDto {
    @IsString()
    @IsNotEmpty()
    professionalProfileId!: string;

    @IsInt()
    @Min(1, { message: 'Rating must be at least 1' })
    @Max(5, { message: 'Rating must not exceed 5' })
    rating!: number;

    @IsString()
    @IsOptional()
    @MaxLength(1000, { message: 'Comment must not exceed 1000 characters' })
    comment?: string;
}
