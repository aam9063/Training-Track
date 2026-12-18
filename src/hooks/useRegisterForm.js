import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { showSuccess } from '../lib/toast';
import { postAuthPath } from '../features/auth';

const registerSchema = z.object({
  firstName: z.string().min(1, 'El nombre es requerido'),
  lastName: z.string().min(1, 'El apellido es requerido'),
  email: z
    .string()
    .min(1, 'El email es requerido')
    .regex(/^[^\s@]+@[^\s@]+/, 'El email debe contener @'),
  password: z
    .string()
    .min(1, 'La contraseña es requerida')
    .min(8, 'La contraseña debe tener al menos 8 caracteres'),
  confirmPassword: z.string().min(1, 'Confirma tu contraseña'),
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Debes aceptar los términos y condiciones' }),
  }),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Las contraseñas no coinciden',
  path: ['confirmPassword'],
});

// Athlete-only registration: every new account is an independent athlete.
export default function useRegisterForm() {
  const navigate = useNavigate();
  const { signUp, signInWithGoogle, refreshProfile } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  const form = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
      acceptTerms: false,
    },
  });

  const onSubmit = async (data) => {
    setIsLoading(true);

    try {
      const { data: signUpData, error } = await signUp({
        email: data.email,
        password: data.password,
        role: 'athlete',
        firstName: data.firstName,
        lastName: data.lastName,
        isIndependent: true,
      });

      if (error) throw error;

      const userId = signUpData?.user?.id;
      const hasSession = Boolean(signUpData?.session);

      if (hasSession && userId) {
        // Persist is_independent on public.users when we already have a
        // session (RLS rejects anon writes). Without a session, the DB trigger
        // reads raw_user_meta_data.is_independent on first insert.
        const { error: flagErr } = await supabase
          .from('users')
          .update({ is_independent: true })
          .eq('id', userId);
        if (flagErr) {
          console.warn('[register] is_independent flag update failed', flagErr.message);
        }

        // Pass the id explicitly: onAuthStateChange may not have propagated
        // the new user into AuthContext yet.
        await refreshProfile(userId);

        showSuccess('¡Bienvenido! Tu cuenta está lista.');
        navigate(postAuthPath(undefined, { justSignedUp: true }), { replace: true });
        return;
      }

      // No session: email verification required.
      showSuccess('Revisa tu email para confirmar tu cuenta');
      setSuccessMessage('Revisa tu email para confirmar tu cuenta.');
      setTimeout(() => navigate('/login'), 2000);
    } catch (err) {
      form.setError('root', {
        message: err.message || 'Error al crear la cuenta. Intenta de nuevo.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleRegister = async () => {
    try {
      const { error } = await signInWithGoogle({ role: 'athlete' });
      if (error) throw error;
    } catch {
      form.setError('root', { message: 'Error al registrar con Google' });
    }
  };

  return {
    form,
    isLoading,
    successMessage,
    onSubmit: form.handleSubmit(onSubmit),
    handleGoogleRegister,
  };
}
