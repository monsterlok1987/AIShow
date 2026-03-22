import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, User as FirebaseUser, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, onSnapshot, Timestamp, getDocFromServer, runTransaction, deleteDoc, writeBatch } from 'firebase/firestore';

// Import the Firebase configuration
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// --- Error Handling ---
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Connection Test ---
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration. ");
    }
  }
}
testConnection();

// --- Auth Helpers ---
export const loginWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error('Login error:', error);
    throw error;
  }
};

export const logout = () => signOut(auth);

// --- Email Domain Validation ---
const ALLOWED_DOMAINS = ['gmail.com', 'outlook.com', 'qq.com', 'hotmail.com', 'live.com', 'icloud.com'];
export const isValidEmailDomain = (email: string) => {
  const domain = email.split('@')[1]?.toLowerCase();
  return ALLOWED_DOMAINS.includes(domain);
};

// --- User Profile Helpers ---
export interface UserProfile {
  uid: string;
  username: string;
  email: string;
  role: 'user' | 'admin';
  vipUntil?: Timestamp;
  isVip?: boolean;
  activationCode: string;
  photoURL?: string;
}

export const isVipValid = (profile: UserProfile | null): boolean => {
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  if (!profile.isVip) return false;
  if (!profile.vipUntil) return false;
  return profile.vipUntil.toMillis() > Date.now();
};

export const getUserProfile = async (uid: string): Promise<UserProfile | null> => {
  const path = `users/${uid}`;
  try {
    const docRef = doc(db, 'users', uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as UserProfile;
    }

    // Super admin fallback if document doesn't exist yet
    if (auth.currentUser?.email === 'monsterlok1987@gmail.com') {
      return {
        uid,
        username: '超级管理员',
        email: auth.currentUser.email,
        role: 'admin',
        isVip: true,
        vipUntil: Timestamp.fromMillis(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000), // 100 years
        activationCode: 'SUPER_ADMIN'
      } as UserProfile;
    }

    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
};

// --- Registration Logic ---
export const registerWithEmail = async (email: string, password: string, username: string, code: string) => {
  if (!isValidEmailDomain(email)) {
    throw new Error('仅支持常用邮箱注册 (Gmail, Outlook, QQ等)');
  }

  // 1. Check activation code
  const isSuperAdmin = email === 'monsterlok1987@gmail.com';
  let codeData: ActivationCode | null = null;
  let codeRef: any = null;

  if (!isSuperAdmin) {
    if (!code) throw new Error('请输入激活码');
    codeRef = doc(db, 'activation_codes', code);
    const codeSnap = await getDoc(codeRef);
    if (!codeSnap.exists()) {
      throw new Error('激活码无效');
    }
    codeData = codeSnap.data() as ActivationCode;
    if (codeData.isUsed) {
      throw new Error('激活码已被使用');
    }
  }

  // 2. Create Auth User
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  const user = userCredential.user;

  // 3. Send Verification Email
  await sendEmailVerification(user);

  // 4. Create Profile and Mark Code as Used (Transaction)
  try {
    await runTransaction(db, async (transaction) => {
      if (!isSuperAdmin && codeData && codeRef) {
        const freshCodeSnap = await transaction.get(codeRef);
        const freshCodeData = freshCodeSnap.data() as ActivationCode | undefined;
        if (freshCodeData?.isUsed) {
          throw new Error('激活码在注册过程中已被他人使用');
        }

        // Mark code as used
        transaction.update(codeRef, {
          isUsed: true,
          usedBy: user.uid,
          usedAt: Timestamp.now()
        });
      }

      // Calculate VIP time
      let vipUntil: Timestamp;
      const now = Timestamp.now();
      if (isSuperAdmin || (codeData && codeData.type === 'permanent')) {
        vipUntil = Timestamp.fromDate(new Date(2099, 11, 31));
      } else if (codeData) {
        const date = now.toDate();
        if (codeData.type === 'day') date.setDate(date.getDate() + 1);
        if (codeData.type === 'month') date.setMonth(date.getMonth() + 1);
        if (codeData.type === 'year') date.setFullYear(date.getFullYear() + 1);
        vipUntil = Timestamp.fromDate(date);
      } else {
        vipUntil = now;
      }

      // Create user profile
      const userRef = doc(db, 'users', user.uid);
      transaction.set(userRef, {
        uid: user.uid,
        username,
        email,
        role: isSuperAdmin ? 'admin' : 'user',
        isVip: true,
        vipUntil,
        activationCode: code || 'SUPER_ADMIN'
      });
    });
  } catch (error) {
    console.error('Registration failed:', error);
    if (error instanceof Error && error.message.includes('operation-not-allowed')) {
      throw new Error('Firebase 配置错误: 请在 Firebase 控制台的 Authentication 页面启用 "Email/Password" 登录方式。');
    }
    throw error;
  }

  return user;
};

export const loginWithEmail = async (email: string, password: string) => {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return userCredential.user;
  } catch (error) {
    if (error instanceof Error && error.message.includes('operation-not-allowed')) {
      throw new Error('Firebase 配置错误: 请在 Firebase 控制台的 Authentication 页面启用 "Email/Password" 登录方式。');
    }
    throw error;
  }
};

// --- Activation Code Helpers ---
export interface ActivationCode {
  code: string;
  type: 'day' | 'month' | 'year' | 'permanent';
  isUsed: boolean;
  usedBy?: string;
  usedByEmail?: string;
  usedAt?: Timestamp;
  createdAt: Timestamp;
}

export const generateActivationCode = async (type: ActivationCode['type']) => {
  const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
  const code = `AIS${randomStr}`;
  const codeRef = doc(db, 'activation_codes', code);
  const codeData: ActivationCode = {
    code,
    type,
    isUsed: false,
    createdAt: Timestamp.now()
  };
  await setDoc(codeRef, codeData);
  return code;
};

export const generateBatchActivationCodes = async (type: ActivationCode['type'], count: number) => {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
    const code = `AIS${randomStr}`;
    const codeRef = doc(db, 'activation_codes', code);
    const codeData: ActivationCode = {
      code,
      type,
      isUsed: false,
      createdAt: Timestamp.now()
    };
    await setDoc(codeRef, codeData);
    codes.push(code);
  }
  return codes;
};

export const getAllUsers = async () => {
  const q = query(collection(db, 'users'));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as UserProfile);
};

export const getAllActivationCodes = async () => {
  const q = query(collection(db, 'activation_codes'));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as ActivationCode);
};

export const updateUserVipUntil = async (uid: string, date: Date) => {
  const userRef = doc(db, 'users', uid);
  await updateDoc(userRef, {
    vipUntil: Timestamp.fromDate(date),
    isVip: date.getTime() > Date.now()
  });
};

export const updateUserProfilePhoto = async (uid: string, photoURL: string) => {
  const userRef = doc(db, 'users', uid);
  await updateDoc(userRef, { photoURL });
};

export const deleteActivationCode = async (code: string) => {
  const codeRef = doc(db, 'activation_codes', code);
  await deleteDoc(codeRef);
};

export const toggleActivationCodeStatus = async (code: string, isUsed: boolean) => {
  const codeRef = doc(db, 'activation_codes', code);
  await updateDoc(codeRef, { isUsed });
};

export const batchDeleteActivationCodes = async (codes: string[]) => {
  const batch = writeBatch(db);
  codes.forEach(code => {
    const ref = doc(db, 'activation_codes', code);
    batch.delete(ref);
  });
  await batch.commit();
};

export const batchToggleActivationCodesStatus = async (codes: string[], isUsed: boolean) => {
  const batch = writeBatch(db);
  codes.forEach(code => {
    const ref = doc(db, 'activation_codes', code);
    batch.update(ref, { isUsed });
  });
  await batch.commit();
};

export const useActivationCode = async (code: string, uid: string): Promise<void> => {
  const path = `activation_codes/${code}`;
  try {
    const codeRef = doc(db, 'activation_codes', code);
    const codeSnap = await getDoc(codeRef);
    
    if (!codeSnap.exists()) {
      throw new Error('激活码不存在');
    }
    
    const codeData = codeSnap.data() as ActivationCode;
    if (codeData.isUsed) {
      throw new Error('激活码已被使用');
    }
    
    // Update code
    await updateDoc(codeRef, {
      isUsed: true,
      usedBy: uid,
      usedAt: Timestamp.now()
    });
    
    // Update user VIP status
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    const userData = userSnap.data() as UserProfile;
    
    let newVipUntil: Timestamp;
    const now = Timestamp.now();
    const currentVipUntil = userData.vipUntil && userData.vipUntil.toMillis() > now.toMillis() 
      ? userData.vipUntil.toDate() 
      : now.toDate();
    
    if (codeData.type === 'permanent') {
      newVipUntil = Timestamp.fromDate(new Date(2099, 11, 31)); // Permanent
    } else {
      const date = new Date(currentVipUntil);
      if (codeData.type === 'day') date.setDate(date.getDate() + 1);
      if (codeData.type === 'month') date.setMonth(date.getMonth() + 1);
      if (codeData.type === 'year') date.setFullYear(date.getFullYear() + 1);
      newVipUntil = Timestamp.fromDate(date);
    }
    
    await updateDoc(userRef, {
      vipUntil: newVipUntil,
      isVip: true
    });
    
  } catch (error) {
    if (error instanceof Error && error.message.includes('激活码')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};
