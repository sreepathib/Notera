import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, LogOut, Trash2 } from 'lucide-react';
import { api, avatarURL, errorMessage, hosted } from './api';
import { Modal } from './ui';

type Profile = { display_name: string; school_name: string | null; avatar_path: string | null };

async function compressAvatar(file: File) {
  const image = new Image();
  const source = URL.createObjectURL(file);
  try {
    image.src = source;
    await image.decode();
    const ratio = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare this profile picture.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not prepare this profile picture.')), 'image/webp', 0.82),
    );
  } catch (reason) {
    if (reason instanceof Error && reason.message === 'Could not prepare this profile picture.') throw reason;
    throw new Error('Choose a valid image for your profile picture.', { cause: reason });
  } finally {
    URL.revokeObjectURL(source);
  }
}

export default function ProfileSettings({
  email,
  onClose,
  onSignOut,
}: {
  email: string;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [school, setSchool] = useState('');
  const [emailAddress, setEmailAddress] = useState(email);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [currentAvatar, setCurrentAvatar] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const objectUrls = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    const urls = objectUrls.current;
    void api.profile().then((data) => {
      if (!active) return;
      setProfile(data);
      setDisplayName(data.display_name);
      setSchool(data.school_name || '');
      if (data.avatar_path && hosted)
        void avatarURL(data.avatar_path).then((url) => {
          if (active) {
            urls.add(url);
            setCurrentAvatar(url);
          }
          else URL.revokeObjectURL(url);
        }).catch((reason) => { if (active) setError(errorMessage(reason)); });
    }).catch((reason) => { if (active) setError(errorMessage(reason)); });
    return () => {
      active = false;
      urls.forEach(URL.revokeObjectURL);
      urls.clear();
    };
  }, []);

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) {
      setError('Choose an image up to 12 MB.');
      return;
    }
    if (preview.startsWith('blob:')) {
      URL.revokeObjectURL(preview);
      objectUrls.current.delete(preview);
    }
    setPhoto(file);
    const url = URL.createObjectURL(file);
    objectUrls.current.add(url);
    setPreview(url);
    setError('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    let uploaded = '';
    let profileSaved = false;
    try {
      if (!displayName.trim()) throw new Error('Enter your display name.');
      if (displayName.trim().length > 60) throw new Error('Display names can be up to 60 characters.');
      if (school.trim().length > 120) throw new Error('School names can be up to 120 characters.');
      const avatarPath = photo ? await api.uploadAvatar(await compressAvatar(photo)) : profile?.avatar_path || null;
      uploaded = photo ? avatarPath || '' : '';
      await api.updateProfile(displayName.trim(), school.trim() || null, avatarPath);
      profileSaved = true;
      if (photo && uploaded) {
        setCurrentAvatar(preview);
        if (profile?.avatar_path) await api.deleteAvatar(profile.avatar_path);
      }
      if (emailAddress.trim() && emailAddress.trim() !== email) {
        await api.updateEmail(emailAddress.trim());
        setMessage('Profile saved. Confirm the email change using the link sent to your new address.');
      } else setMessage('Profile saved.');
      setProfile({ display_name: displayName.trim(), school_name: school.trim() || null, avatar_path: avatarPath });
      setPhoto(null);
      if (preview.startsWith('blob:')) objectUrls.current.delete(preview);
      setPreview('');
    } catch (reason) {
      if (uploaded && !profileSaved) await api.deleteAvatar(uploaded);
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!window.confirm('Delete your Notera account and profile? This cannot be undone.')) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteAccount();
      await api.signOut(true);
      onClose();
      onSignOut();
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return (
    <Modal title="Profile settings" onClose={onClose} locked={busy}>
      <form onSubmit={(event) => void save(event)}>
        <div className="profile-photo-row">
          <div className="profile-photo">
            {preview || currentAvatar ? <img src={preview || currentAvatar} alt="Your profile" /> : <span>{displayName.trim().slice(0, 1).toUpperCase() || '?'}</span>}
          </div>
          <input ref={input} className="sr-only" type="file" accept="image/*" onChange={choosePhoto} />
          <button type="button" className="btn secondary" onClick={() => input.current?.click()} disabled={busy || !hosted}>
            <Camera size={16} /> {photo ? 'Choose another photo' : 'Change photo'}
          </button>
        </div>
        <label className="field">
          Display name
          <input required maxLength={60} value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </label>
        <label className="field">
          Email address <small>Private to you</small>
          <input type="email" autoComplete="email" disabled={!hosted} value={emailAddress} onChange={(event) => setEmailAddress(event.target.value)} />
        </label>
        <label className="field">
          School or college <small>(optional)</small>
          <input maxLength={120} value={school} onChange={(event) => setSchool(event.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="auth-success" role="status">{message}</p>}
        <div className="modal-foot">
          {hosted && <button type="button" className="text-button" disabled={busy} onClick={() => void api.signOut().then(onSignOut).catch((reason) => setError(errorMessage(reason)))}><LogOut size={15} /> Sign out</button>}
          <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || !profile}>{busy ? 'Saving…' : 'Save profile'}</button>
        </div>
      </form>
      {hosted && (
        <div className="account-danger">
          <p>Deleting your account permanently removes your profile and group memberships.</p>
          <button type="button" className="text-button danger-button" disabled={busy} onClick={() => void deleteAccount()}>
            <Trash2 size={15} /> Delete account
          </button>
        </div>
      )}
    </Modal>
  );
}
