/**
 * Shared model: entities, value objects and repository interfaces for the common domain.
 */
export * from './value-objects/email.vo';
export * from './value-objects/money.vo';
export * from './value-objects/appointment-status.vo';
export * from './entities/user.entity';
export * from './entities/tenant.entity';
export * from './entities/membership.entity';
export * from './entities/service.entity';
export * from './entities/professional-profile.entity';
export * from './entities/appointment.entity';
export * from './entities/review.entity';
export * from './entities/notification.entity';
export * from './repositories/professional.repository.interface';
export * from './repositories/service.repository.interface';
export * from './repositories/appointment.repository.interface';
export * from './repositories/review.repository.interface';
export * from './repositories/favorite.repository.interface';
export * from './repositories/notification.repository.interface';
