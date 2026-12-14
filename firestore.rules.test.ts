/**
 * Phase 0 Security Test Specification for /tenders and /users rules.
 * Verifies all Dirty Dozen adversarial payloads against expected PERMISSION_DENIED outcomes.
 */
export interface RuleTestCase {
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    name: '1. Unauthenticated read on /tenders/t1',
    path: '/tenders/t1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified email write on /tenders/t1',
    path: '/tenders/t1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    payload: { ownerId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Cross-tenant GET on /tenders/userA_t1',
    path: '/tenders/userA_t1',
    operation: 'get',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Cross-tenant LIST without owner filter',
    path: '/tenders',
    operation: 'list',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Identity spoofing on create (ownerId != auth.uid)',
    path: '/tenders/t2',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', tenderNumber: '01/2026' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Shadow field injection (isAdmin: true)',
    path: '/tenders/t3',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Oversized / invalid ID poisoning',
    path: `/tenders/${'a'.repeat(200)}`,
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Client timestamp forgery on create',
    path: '/tenders/t4',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Immutable ownerId mutation on update',
    path: '/tenders/userA_t1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Immutable createdAt mutation on update',
    path: '/tenders/userA_t1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { createdAt: '2021-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Type / regex poisoning on wilayaCode',
    path: '/tenders/userA_t1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { wilayaCode: 'ABC999' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Cross-tenant PII GET on /users/userA',
    path: '/users/userA',
    operation: 'get',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
