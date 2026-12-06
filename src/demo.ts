import type { Book } from './data';

export const demoNotebook: Book = {
  id: 'notera-demo-group',
  title: 'Class 12 Science',
  invite_token: '',
  owner_id: 'demo-owner',
  me: 'demo-owner',
  revision: 1,
  members: [
    { id: 'demo-owner', name: 'Aarav Sharma', avatar_path: null },
    { id: 'demo-member-1', name: 'Maya Patel', avatar_path: null },
    { id: 'demo-member-2', name: 'Ishaan Rao', avatar_path: null },
  ],
  invitations: [],
  nodes: [
    { id: 'physics', parent_id: null, kind: 'subject', title: 'Physics', position: 1 },
    { id: 'ray-optics', parent_id: 'physics', kind: 'chapter', title: 'Ray Optics', position: 1 },
    { id: 'refraction', parent_id: 'ray-optics', kind: 'topic', title: 'Refraction at spherical surfaces', position: 1 },
    { id: 'lens', parent_id: 'ray-optics', kind: 'topic', title: 'Lens formula derivation', position: 2 },
    { id: 'chemistry', parent_id: null, kind: 'subject', title: 'Chemistry', position: 2 },
    { id: 'electrochemistry', parent_id: 'chemistry', kind: 'chapter', title: 'Electrochemistry', position: 1 },
    { id: 'galvanic', parent_id: 'electrochemistry', kind: 'topic', title: 'Galvanic cells', position: 1 },
    { id: 'mathematics', parent_id: null, kind: 'subject', title: 'Mathematics', position: 3 },
    { id: 'integrals', parent_id: 'mathematics', kind: 'chapter', title: 'Integrals', position: 1 },
    { id: 'area', parent_id: 'integrals', kind: 'topic', title: 'Area under a curve', position: 1 },
  ],
  assets: [
    { id: 'refraction-1', topic_id: 'refraction', page_number: 1, path: 'sample:refraction-1.webp', thumbnail: 'sample:refraction-1-thumb.webp', filename: 'Refraction — page 1' },
    { id: 'refraction-2', topic_id: 'refraction', page_number: 2, path: 'sample:refraction-2.webp', thumbnail: 'sample:refraction-2-thumb.webp', filename: 'Refraction — page 2' },
    { id: 'refraction-3', topic_id: 'refraction', page_number: 3, path: 'sample:refraction-3.webp', thumbnail: 'sample:refraction-3-thumb.webp', filename: 'Refraction — page 3' },
    { id: 'lens-1', topic_id: 'lens', page_number: 1, path: 'sample:lens-1.webp', thumbnail: 'sample:lens-1-thumb.webp', filename: 'Lens formula — page 1' },
    { id: 'lens-3', topic_id: 'lens', page_number: 3, path: 'sample:lens-3.webp', thumbnail: 'sample:lens-3-thumb.webp', filename: 'Lens formula — page 3' },
  ],
  requests: [
    { id: 'lens-request', topic_id: 'lens', page_number: 2, note: 'Could someone share the sign convention derivation?' },
    { id: 'galvanic-request', topic_id: 'galvanic', page_number: null, note: 'Notes from Thursday’s lab discussion' },
    { id: 'area-request', topic_id: 'area', page_number: 1, note: '' },
  ],
};
