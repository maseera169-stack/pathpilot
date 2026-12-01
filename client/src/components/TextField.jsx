import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function TextField({ label, name, error, type = 'text', ...rest }) {
  const [show, setShow] = useState(false);
  const isPassword = type === 'password';
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label htmlFor={name}>{label}</label>
      <div className="input-wrap">
        <input id={name} name={name} type={isPassword && show ? 'text' : type}
          aria-invalid={!!error} aria-describedby={error ? `${name}-err` : undefined} {...rest} />
        {isPassword && (
          <button type="button" className="icon-btn" onClick={() => setShow((s) => !s)}
            aria-label={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {error && <p id={`${name}-err`} className="field-error">{error}</p>}
    </div>
  );
}
