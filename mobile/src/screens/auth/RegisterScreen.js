import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import { useEffect } from 'react';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { appleAuth, appleAuthAndroid } from '@invertase/react-native-apple-authentication';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import { COLORS, FONTS } from '../../utils/theme';
import { rs, rv, rm } from '../../utils/responsive';

export default function RegisterScreen({ navigation }) {
  const [authMode, setAuthMode] = useState('signup'); // 'signup' or 'login'
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // UI Error States
  const [generalError, setGeneralError] = useState('');
  const [firstNameError, setFirstNameError] = useState('');
  const [lastNameError, setLastNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    try {
      GoogleSignin.configure({
        webClientId: '680555726982-unss1uvmtplpbe0bgs68uqmtkcrphbi6.apps.googleusercontent.com',
        iosClientId: '680555726982-6h74ml3b6pnc9d6m0ph3ffrnbsv5485m.apps.googleusercontent.com',
        offlineAccess: true,
      });
    } catch (e) {
      console.log('GoogleSignin configure skipped:', e);
    }
  }, []);

  const handleGoogleLogin = async () => {
    try {
      await GoogleSignin.hasPlayServices();
      try { await GoogleSignin.signOut(); } catch (e) { } // Force account picker
      const userInfo = await GoogleSignin.signIn();

      if (userInfo.type === 'cancelled') {
        return;
      }

      const user = userInfo.data ? userInfo.data.user : userInfo.user;
      if (!user) {
        throw new Error('Unable to retrieve user data from Google');
      }

      setLoading(true);
      const fcmToken = await AsyncStorage.getItem('fcmToken');
      const payload = {
        googleId: user.id,
        email: user.email,
        name: user.name,
        avatar: user.photo,
        device_platform: Platform.OS,
        device_id: 'device_' + Math.random().toString(36).substring(7),
        push_token: fcmToken || '',
        app_version: '1.0.6'
      };

      const response = await api.post('/auth/google', payload);
      const data = response.data;

      if (data.success) {
        await AsyncStorage.setItem('accessToken', data.accessToken || '');
        if (data.refreshToken) {
          await AsyncStorage.setItem('refreshToken', data.refreshToken);
        }
        if (data.user) {
          await AsyncStorage.setItem('user', JSON.stringify(data.user));
        }
        if (fcmToken) {
          api.put('/account/fcm-token', { fcmToken }).catch(e => console.log('FCM sync error:', e));
        }

        const userRole = data.user?.role?.toLowerCase() || '';
        if (userRole === 'admin' || userRole.includes('admin') || userRole === 'super_admin' || userRole === 'super admin') {
          navigation.replace('AdminTabs');
        } else {
          navigation.replace('MainTabs');
        }
      } else {
        AlertService.show({ type: 'error', title: 'Login Failed', message: data.message || 'Invalid Google credentials' });
      }
    } catch (error) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
        // user cancelled the login flow
      } else if (error.code === statusCodes.IN_PROGRESS) {
        // operation (e.g. sign in) is in progress already
      } else if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        AlertService.show({ type: 'error', title: 'Error', message: 'Play services not available or outdated.' });
      } else {
        console.error('Google Sign-In error:', error);
        const errMsg = error?.message || error?.code || JSON.stringify(error) || 'Failed to complete Google Login.';
        AlertService.show({ type: 'error', title: 'Google Sign-In Error', message: `Failed to complete Google Login: ${errMsg}` });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAppleLogin = async () => {
    try {
      setLoading(true);
      const fcmToken = await AsyncStorage.getItem('fcmToken');

      if (Platform.OS === 'ios') {
        if (!appleAuth.isSupported) {
          AlertService.show({
            type: 'info',
            title: 'Apple Sign-In',
            message: 'Apple Sign-In is only supported on iOS devices (iOS 13+).',
          });
          return;
        }

        const appleAuthRequestResponse = await appleAuth.performRequest({
          requestedOperation: appleAuth.Operation.LOGIN,
          requestedScopes: [appleAuth.Scope.EMAIL, appleAuth.Scope.FULL_NAME],
        });

        const credentialState = await appleAuth.getCredentialStateForUser(appleAuthRequestResponse.user);

        if (credentialState === appleAuth.State.AUTHORIZED) {
          const { user, email, fullName } = appleAuthRequestResponse;
          const name = fullName ? `${fullName.givenName || ''} ${fullName.familyName || ''}`.trim() : '';

          const payload = {
            appleId: user,
            email: email || '',
            name: name || 'Apple User',
            device_platform: Platform.OS,
            device_id: 'device_' + Math.random().toString(36).substring(7),
            push_token: fcmToken || '',
            app_version: '1.0.6'
          };

          const response = await api.post('/auth/apple', payload);
          const data = response.data;

          if (data.success) {
            await AsyncStorage.setItem('accessToken', data.accessToken || '');
            if (data.refreshToken) await AsyncStorage.setItem('refreshToken', data.refreshToken);
            if (data.user) await AsyncStorage.setItem('user', JSON.stringify(data.user));
            if (fcmToken) {
              api.put('/account/fcm-token', { fcmToken }).catch(e => console.log('FCM sync error:', e));
            }

            const userRole = data.user?.role?.toLowerCase() || '';
            if (userRole.includes('admin')) {
              navigation.replace('AdminTabs');
            } else {
              navigation.replace('MainTabs');
            }
          } else {
            AlertService.show({ type: 'error', title: 'Login Failed', message: data.message || 'Invalid Apple credentials' });
          }
        }
      } else {
        // Android Apple Sign-In via Web OAuth
        try {
          if (!appleAuthAndroid || !appleAuthAndroid.configure) {
            AlertService.show({
              type: 'info',
              title: 'Apple Sign-In',
              message: 'Apple Sign-In module requires rebuilding native Android app.',
            });
            return;
          }

          const responseType = appleAuthAndroid.ResponseType?.ALL || 'code id_token';
          const scope = appleAuthAndroid.Scope?.ALL || 'name email';

          appleAuthAndroid.configure({
            clientId: 'com.doseboxmobile.web',
            redirectUri: 'https://dosebox.in/api/auth/apple/callback',
            responseType,
            scope,
          });

          const response = await appleAuthAndroid.signIn();
          if (response && (response.id_token || response.code)) {
            const userObj = response.user;
            const name = userObj?.name ? `${userObj.name.firstName || ''} ${userObj.name.lastName || ''}`.trim() : 'Apple User';

            const payload = {
              appleId: response.code || response.id_token,
              email: userObj?.email || '',
              name: name || 'Apple User',
              device_platform: Platform.OS,
              device_id: 'device_' + Math.random().toString(36).substring(7),
              push_token: fcmToken || '',
              app_version: '1.0.6'
            };

            const apiRes = await api.post('/auth/apple', payload);
            const data = apiRes.data;

            if (data.success) {
              await AsyncStorage.setItem('accessToken', data.accessToken || '');
              if (data.refreshToken) await AsyncStorage.setItem('refreshToken', data.refreshToken);
              if (data.user) await AsyncStorage.setItem('user', JSON.stringify(data.user));
              if (fcmToken) {
                api.put('/account/fcm-token', { fcmToken }).catch(e => console.log('FCM sync error:', e));
              }

              const userRole = data.user?.role?.toLowerCase() || '';
              if (userRole.includes('admin')) {
                navigation.replace('AdminTabs');
              } else {
                navigation.replace('MainTabs');
              }
            } else {
              AlertService.show({ type: 'error', title: 'Login Failed', message: data.message || 'Invalid Apple credentials' });
            }
          }
        } catch (androidErr) {
          if (!androidErr?.message?.includes('E_SIGN_IN_CANCELLED')) {
            console.error('Android Apple Sign-In error:', androidErr);
            AlertService.show({ type: 'error', title: 'Apple Sign-In', message: androidErr.message || 'Failed to sign in with Apple.' });
          }
        }
      }
    } catch (error) {
      if (error.code !== appleAuth.Error.CANCELED) {
        console.error('Apple Sign-In error:', error);
        const errMsg = error.message || '';
        if (errMsg.includes('1000') || errMsg.includes('AuthorizationError')) {
          AlertService.show({
            type: 'error',
            title: 'Apple Sign-In Error',
            message: 'Apple Sign-In failed (Error 1000). Ensure an Apple ID is signed in under iOS Settings and Sign in with Apple capability is enabled.',
          });
        } else {
          AlertService.show({ type: 'error', title: 'Apple Sign-In Error', message: errMsg || 'Failed to complete Apple Login.' });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    setGeneralError('');
    setFirstNameError('');
    setLastNameError('');
    setEmailError('');
    setPhoneError('');
    setPasswordError('');

    let hasError = false;

    if (!firstName.trim()) { setFirstNameError('Required'); hasError = true; }
    if (!lastName.trim()) { setLastNameError('Required'); hasError = true; }

    if (hasError) {
      AlertService.show({ type: 'error', title: 'Missing Fields', message: 'First name and last name are required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email.trim()) {
      setEmailError('Please enter your email');
      if (!hasError) AlertService.show({ type: 'error', title: 'Invalid Email', message: 'Please enter your email.' });
      hasError = true;
    } else if (!emailRegex.test(email)) {
      setEmailError('Invalid email format');
      if (!hasError) AlertService.show({ type: 'error', title: 'Invalid Email', message: 'Invalid email format.' });
      hasError = true;
    }

    const cleanPhone = phone.trim().replace(/[\s\-+]/g, '').replace(/^91/, '');
    if (!phone.trim()) {
      setPhoneError('Phone number is required');
      if (!hasError) AlertService.show({ type: 'error', title: 'Invalid Phone', message: 'Phone number is required.' });
      hasError = true;
    } else if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setPhoneError('Enter a valid 10-digit Indian mobile number');
      if (!hasError) AlertService.show({ type: 'error', title: 'Invalid Phone', message: 'Enter a valid 10-digit Indian mobile number.' });
      hasError = true;
    }

    if (!password) {
      setPasswordError('Please set a password');
      if (!hasError) AlertService.show({ type: 'error', title: 'Invalid Password', message: 'Please set a password.' });
      hasError = true;
    } else if (password.length < 6) {
      setPasswordError('Password must be at least 6 characters');
      if (!hasError) AlertService.show({ type: 'error', title: 'Invalid Password', message: 'Password must be at least 6 characters.' });
      hasError = true;
    }

    if (hasError) return;

    setLoading(true);
    try {
      const name = `${firstName.trim()} ${lastName.trim()}`;
      // Step 1: Create the account
      const registerResponse = await api.post('/auth/register', {
        name,
        email: email.trim(),
        password,
        phone: cleanPhone
      });

      if (!registerResponse.data.success) {
        const msg = registerResponse.data.message?.toLowerCase() || '';
        if (msg.includes('exist') || msg.includes('already')) {
          setEmailError('Email already exists');
          AlertService.show({ type: 'error', title: 'Registration Failed', message: 'Email already exists. Please login.' });
        } else {
          setGeneralError(registerResponse.data.message || 'Could not create account');
          AlertService.show({ type: 'error', title: 'Registration Failed', message: registerResponse.data.message || 'Could not create account' });
        }
        setLoading(false);
        return;
      }

      // Step 2: Auto-login to get tokens
      const fcmToken = await AsyncStorage.getItem('fcmToken');
      const loginResponse = await api.post('/auth/login', {
        email: email.trim(),
        password,
        device_platform: Platform.OS,
        device_id: 'device_' + Math.random().toString(36).substring(7),
        push_token: fcmToken || '',
        app_version: '1.0.6',
      });

      const loginData = loginResponse.data;

      if (loginData.success) {
        await AsyncStorage.setItem('accessToken', loginData.accessToken);
        if (loginData.refreshToken) await AsyncStorage.setItem('refreshToken', loginData.refreshToken);
        await AsyncStorage.setItem('user', JSON.stringify(loginData.user));
        if (fcmToken) {
          api.put('/account/fcm-token', { fcmToken }).catch(e => console.log('FCM sync error:', e));
        }
        navigation.replace('MainTabs');
      } else {
        AlertService.show({
          type: 'success',
          title: 'Account Created!',
          message: 'Your account is ready. Please sign in.',
          buttons: [{ text: 'Sign In', onPress: () => navigation.replace('Login') }]
        });
      }
    } catch (error) {
      console.error('Register error:', error);
      const message = error?.response?.data?.message || 'Could not connect to the server.';
      const lowerMsg = message.toLowerCase();
      if (lowerMsg.includes('exist')) {
        setEmailError('Email already exists');
        AlertService.show({ type: 'error', title: 'Registration Failed', message: 'Email already exists. Please login.' });
      } else {
        setGeneralError(message);
        AlertService.show({ type: 'error', title: 'Error', message });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = (mode) => {
    if (mode === 'login') {
      navigation.navigate('Login');
    } else {
      setAuthMode('signup');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

          <TouchableOpacity
            onPress={() => navigation.navigate('GuestTabs', { screen: 'HomeTab' })}
            style={styles.backButton}
            hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
          >
            <Ionicons name="chevron-back" size={24} color="#111827" />
          </TouchableOpacity>

          <View style={styles.headerContainer}>
            <Text style={styles.title}>Get Started Now</Text>
            <Text style={styles.subtitle}>Create an account or log in to explore about our app</Text>
          </View>

          {/* TOGGLE SWITCH */}
          <View style={styles.toggleContainer}>
            <TouchableOpacity
              style={[styles.toggleBtn, authMode === 'login' && styles.toggleBtnActive]}
              onPress={() => handleToggle('login')}
              activeOpacity={0.8}
            >
              <Text style={[styles.toggleText, authMode === 'login' && styles.toggleTextActive]}>Log In</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, authMode === 'signup' && styles.toggleBtnActive]}
              onPress={() => handleToggle('signup')}
              activeOpacity={0.8}
            >
              <Text style={[styles.toggleText, authMode === 'signup' && styles.toggleTextActive]}>Sign Up</Text>
            </TouchableOpacity>
          </View>

          {generalError ? (
            <View style={styles.generalErrorBox}>
              <Ionicons name="warning" size={20} color="#DC2626" style={{ marginRight: 8 }} />
              <Text style={styles.generalErrorText}>{generalError}</Text>
            </View>
          ) : null}

          <View style={styles.formContainer}>
            {/* ROW: FIRST NAME / LAST NAME */}
            <View style={styles.row}>
              <View style={[styles.inputGroup, { flex: 1, marginRight: rs(10) }]}>
                <Text style={styles.label}>First Name</Text>
                <TextInput
                  style={[styles.input, firstNameError && styles.inputError]}
                  placeholder="John"
                  placeholderTextColor="#9ca3af"
                  value={firstName}
                  onChangeText={(t) => { setFirstName(t); setFirstNameError(''); }}
                />
                {firstNameError ? <Text style={styles.errorText}>{firstNameError}</Text> : null}
              </View>
              <View style={[styles.inputGroup, { flex: 1, marginLeft: rs(10) }]}>
                <Text style={styles.label}>Last Name</Text>
                <TextInput
                  style={[styles.input, lastNameError && styles.inputError]}
                  placeholder="Doe"
                  placeholderTextColor="#9ca3af"
                  value={lastName}
                  onChangeText={(t) => { setLastName(t); setLastNameError(''); }}
                />
                {lastNameError ? <Text style={styles.errorText}>{lastNameError}</Text> : null}
              </View>
            </View>

            {/* EMAIL */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={[styles.input, emailError && styles.inputError]}
                placeholder="name@example.com"
                placeholderTextColor="#9ca3af"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={(t) => { setEmail(t); setEmailError(''); }}
              />
              {emailError ? <Text style={styles.errorText}>{emailError}</Text> : null}
            </View>

            {/* PHONE NUMBER */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Phone Number <Text style={{ color: '#ef4444' }}>*</Text></Text>
              <TextInput
                style={[styles.input, phoneError && styles.inputError]}
                placeholder="10-digit mobile number"
                placeholderTextColor="#9ca3af"
                keyboardType="phone-pad"
                maxLength={10}
                value={phone}
                onChangeText={(t) => { setPhone(t.replace(/\D/g, '').slice(0, 10)); setPhoneError(''); }}
              />
              {phoneError ? <Text style={styles.errorText}>{phoneError}</Text> : null}
            </View>

            {/* PASSWORD */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Set Password</Text>
              <View style={[styles.inputWithIcon, passwordError && styles.inputError]}>
                <TextInput
                  style={styles.inputFlex}
                  placeholder="••••••••"
                  placeholderTextColor="#9ca3af"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={(t) => { setPassword(t); setPasswordError(''); }}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={{ padding: rs(4) }}>
                  <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color="#6b7280" />
                </TouchableOpacity>
              </View>
              {passwordError ? <Text style={styles.errorText}>{passwordError}</Text> : null}
            </View>

            <TouchableOpacity
              style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}
              onPress={handleRegister}
              activeOpacity={0.8}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>Sign Up</Text>
              )}
            </TouchableOpacity>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>Or Sign Up With</Text>
              <View style={styles.dividerLine} />
            </View>

            <View style={styles.socialRow}>
              <TouchableOpacity style={styles.socialButton} onPress={handleGoogleLogin} disabled={loading}>
                <Image source={require('../../assets/images/google-logo.png')} style={{ width: 22, height: 22 }} resizeMode="contain" />
                <Text style={styles.socialText}>Google</Text>
              </TouchableOpacity>
              {Platform.OS === 'ios' && (
                <TouchableOpacity style={styles.socialButton} onPress={handleAppleLogin} disabled={loading}>
                  <Ionicons name="logo-apple" size={22} color="#000" />
                  <Text style={styles.socialText}>Apple</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.footerContainer}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <TouchableOpacity onPress={() => navigation.navigate('Login')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={styles.footerLink}>Log In</Text>
              </TouchableOpacity>
            </View>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>

    </SafeAreaView>

  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAFCFB',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: rs(24),
    paddingTop: rv(20), // Adjusted top padding for back button
    paddingBottom: rv(40),
  },
  backButton: {
    width: rs(40),
    height: rs(40),
    borderRadius: rs(20),
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: rv(20),
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: rv(32),
  },
  title: {
    fontSize: rm(26),
    fontWeight: '800',
    color: '#111827',
    marginBottom: rv(8),
  },
  subtitle: {
    fontSize: rm(14),
    color: '#6b7280',
    fontWeight: '500',
    textAlign: 'center',
    paddingHorizontal: rs(20),
  },
  toggleContainer: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: rs(30),
    padding: rs(4),
    marginBottom: rv(32),
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: rv(14),
    borderRadius: rs(26),
    alignItems: 'center',
  },
  toggleBtnActive: {
    backgroundColor: COLORS.primary, // Using DoseBox Teal
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  toggleText: {
    fontSize: rm(14),
    fontWeight: '600',
    color: '#6b7280',
  },
  toggleTextActive: {
    color: '#fff',
  },
  formContainer: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  inputGroup: {
    marginBottom: rv(12),
  },
  label: {
    fontSize: rm(13),
    fontWeight: '600',
    color: '#4b5563',
    marginBottom: rv(8),
    marginLeft: rs(4),
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: rs(30),
    paddingVertical: rv(12),
    paddingHorizontal: rs(20),
    fontSize: rm(15),
    color: '#111827',
  },
  inputWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: rs(30),
    paddingHorizontal: rs(20),
  },
  inputError: {
    borderColor: '#EF4444',
  },
  errorText: {
    color: '#EF4444',
    fontSize: rm(12),
    marginTop: rv(6),
    marginLeft: rs(8),
  },
  generalErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: rs(12),
    padding: rs(12),
    marginBottom: rv(20),
  },
  generalErrorText: {
    flex: 1,
    color: '#DC2626',
    fontSize: rm(13),
    fontWeight: '500',
  },
  inputFlex: {
    flex: 1,
    paddingVertical: rv(12),
    fontSize: rm(15),
    color: '#111827',
  },
  primaryButton: {
    backgroundColor: COLORS.primary, // Using DoseBox Teal
    paddingVertical: rv(14),
    borderRadius: rs(30),
    alignItems: 'center',
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
    marginTop: rv(12),
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: rm(16),
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  footerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: rv(32),
  },
  footerText: {
    fontSize: rm(14),
    color: '#6b7280',
  },
  footerLink: {
    fontSize: rm(14),
    fontWeight: '700',
    color: COLORS.primary,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: rv(24),
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#e5e7eb',
  },
  dividerText: {
    marginHorizontal: rs(16),
    fontSize: rm(13),
    color: '#9ca3af',
    fontWeight: '500',
  },
  socialRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: rs(16),
  },
  socialButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: rv(12),
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: rs(12),
    backgroundColor: '#fff',
  },
  socialText: {
    marginLeft: rs(8),
    fontSize: rm(14),
    fontWeight: '600',
    color: '#374151',
  },
});
