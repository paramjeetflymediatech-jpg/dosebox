import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView, ActivityIndicator, TouchableOpacity, Alert, KeyboardAvoidingView, Platform, Image, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { launchImageLibrary, launchCamera } from 'react-native-image-picker';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import PermissionsService from '../../services/PermissionsService';
import { getFullImageUrl } from '../../utils/image';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

export default function UserProfileEditScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    avatar: '',
    age: '',
    gender: '',
    bloodGroup: '',
    height: '',
    weight: '',
    dlNo: '',
    gstin: '',
  });
  const [fieldVisibility, setFieldVisibility] = useState({ showDlNo: true, showGstin: true });
  const [errors, setErrors] = useState({});

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await api.get('/account/profile');
      if (res.data?.success) {
        const profile = res.data.data;
        const vis = res.data.visibility;
        if (vis) {
          setFieldVisibility({
            showDlNo: vis.showDlNo !== false,
            showGstin: vis.showGstin !== false,
          });
        }
        setFormData({
          name: profile.name || '',
          phone: profile.phone || '',
          avatar: profile.avatar || '',
          age: profile.age ? String(profile.age) : '',
          gender: profile.gender || '',
          bloodGroup: profile.bloodGroup || '',
          height: profile.height ? String(profile.height) : '',
          weight: profile.weight ? String(profile.weight) : '',
          dlNo: profile.dlNo || '',
          gstin: profile.gstin || '',
        });
      }
    } catch (err) {
      console.error('Failed to load profile:', err);
      AlertService.show({
        type: 'error',
        title: 'Error',
        message: 'Failed to load profile details'
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUploadImage = async (asset) => {
    if (!asset || !asset.uri) return;
    setUploadingAvatar(true);
    setShowPhotoModal(false);

    try {
      const data = new FormData();
      data.append('file', {
        uri: Platform.OS === 'ios' ? asset.uri.replace('file://', '') : asset.uri,
        type: asset.type || 'image/jpeg',
        name: asset.fileName || 'profile.jpg',
      });

      const res = await api.post('/upload', data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (res.data?.success && res.data.fileUrl) {
        const newAvatarUrl = res.data.fileUrl;
        setFormData(prev => ({ ...prev, avatar: newAvatarUrl }));

        // Instantly sync with backend & local storage
        try {
          await api.put('/account/profile', { avatar: newAvatarUrl });
          const userStr = await AsyncStorage.getItem('user');
          if (userStr) {
            const user = JSON.parse(userStr);
            await AsyncStorage.setItem('user', JSON.stringify({ ...user, avatar: newAvatarUrl }));
          }
        } catch (e) {
          console.warn('Auto-save avatar error:', e);
        }

        AlertService.show({
          type: 'success',
          title: 'Success',
          message: 'Profile photo updated successfully!'
        });
      } else {
        AlertService.show({
          type: 'error',
          title: 'Upload Failed',
          message: res.data?.message || 'Failed to upload photo'
        });
      }
    } catch (err) {
      console.error('Avatar upload error:', err);
      AlertService.show({
        type: 'error',
        title: 'Upload Error',
        message: err.response?.data?.message || err.message || 'Failed to upload image'
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const response = await launchImageLibrary({
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 800,
        maxHeight: 800,
      });

      if (response.didCancel) return;
      if (response.errorCode || response.errorMessage) {
        AlertService.show({ type: 'error', title: 'Picker Error', message: response.errorMessage || response.errorCode });
        return;
      }
      if (response.assets && response.assets.length > 0) {
        handleUploadImage(response.assets[0]);
      }
    } catch (err) {
      AlertService.show({ type: 'error', title: 'Error', message: 'Failed to open gallery: ' + err.message });
    }
  };

  const handleTakePhoto = async () => {
    try {
      const hasPermission = await PermissionsService.requestCameraPermission();
      if (!hasPermission) return;

      const response = await launchCamera({
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 800,
        maxHeight: 800,
        saveToPhotos: false,
      });

      if (response.didCancel) return;
      if (response.errorCode || response.errorMessage) {
        AlertService.show({ type: 'error', title: 'Camera Error', message: response.errorMessage || response.errorCode });
        return;
      }
      if (response.assets && response.assets.length > 0) {
        handleUploadImage(response.assets[0]);
      }
    } catch (err) {
      AlertService.show({ type: 'error', title: 'Error', message: 'Failed to open camera: ' + err.message });
    }
  };

  const handleRemovePhoto = async () => {
    setShowPhotoModal(false);
    setFormData(prev => ({ ...prev, avatar: '' }));
    try {
      await api.put('/account/profile', { avatar: null });
      const userStr = await AsyncStorage.getItem('user');
      if (userStr) {
        const user = JSON.parse(userStr);
        await AsyncStorage.setItem('user', JSON.stringify({ ...user, avatar: null }));
      }
      AlertService.show({
        type: 'success',
        title: 'Photo Removed',
        message: 'Profile photo has been removed.'
      });
    } catch (e) {
      console.warn('Remove avatar error:', e);
    }
  };

  const validate = () => {
    let newErrors = {};
    if (!formData.name.trim()) newErrors.name = 'Full name is required';
    
    if (!formData.phone.trim()) {
      newErrors.phone = 'Phone number is required';
    } else if (!/^\d{10}$/.test(formData.phone.trim().replace(/\D/g, ''))) {
      newErrors.phone = 'Enter a valid 10-digit phone number';
    }

    if (formData.age && (isNaN(formData.age) || Number(formData.age) <= 0 || Number(formData.age) > 120)) {
      newErrors.age = 'Invalid age';
    }

    if (formData.height && (isNaN(formData.height) || Number(formData.height) <= 0)) {
      newErrors.height = 'Invalid height';
    }

    if (formData.weight && (isNaN(formData.weight) || Number(formData.weight) <= 0)) {
      newErrors.weight = 'Invalid weight';
    }

    const bloodGroupRegex = /^(A|B|AB|O)[+-]$/i;
    if (formData.bloodGroup && !bloodGroupRegex.test(formData.bloodGroup.trim())) {
      newErrors.bloodGroup = 'E.g. A+, O-, B+';
    }

    if (fieldVisibility.showDlNo && formData.dlNo.trim()) {
      const dl = formData.dlNo.trim();
      if (dl.length < 4 || dl.length > 50) {
        newErrors.dlNo = 'Drug License No. must be 4–50 characters';
      } else if (!/^[A-Za-z0-9/\-.\s]+$/.test(dl)) {
        newErrors.dlNo = 'Contains invalid characters (letters, numbers, /, -, . only)';
      }
    }

    if (fieldVisibility.showGstin && formData.gstin.trim()) {
      const gst = formData.gstin.trim().toUpperCase();
      if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gst)) {
        newErrors.gstin = 'Invalid GSTIN format (e.g. 07AAAAA0000A1Z5)';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) {
      AlertService.show({
        type: 'warning',
        // title: 'Validation Error',
        message: 'Please check the errors highlighted in red.'
      });
      return;
    }

    setSaving(true);
    try {
      const payload = { ...formData };
      if (!fieldVisibility.showDlNo) delete payload.dlNo;
      if (!fieldVisibility.showGstin) delete payload.gstin;
      const res = await api.put('/account/profile', payload);
      if (res.data?.success) {
        // Update local storage user info
        const userStr = await AsyncStorage.getItem('user');
        if (userStr) {
          const user = JSON.parse(userStr);
          await AsyncStorage.setItem('user', JSON.stringify({ ...user, ...res.data.data }));
        }
        AlertService.show({
          type: 'success',
          title: 'Success',
          message: 'Profile updated successfully',
          buttons: [{ text: 'OK', onPress: () => navigation.goBack() }]
        });
      } else {
        AlertService.show({
          type: 'error',
          title: 'Error',
          message: res.data?.message || 'Failed to update profile'
        });
      }
    } catch (err) {
      console.error('Failed to update profile:', err);
      AlertService.show({
        type: 'error',
        title: 'Error',
        message: 'An error occurred while updating your profile'
      });
    } finally {
      setSaving(false);
    }
  };

  const initials = formData.name
    ? formData.name.trim().split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : '?';

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top:16, bottom:16, left:16, right:16}}>
          <Ionicons name="arrow-back" size={rs(24)} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Personal Information</Text>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#1F5C52" />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            
            {/* ── PROFILE PHOTO SECTION ── */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Profile Photo</Text>
              <View style={styles.avatarRow}>
                <View style={styles.avatarContainer}>
                  {formData.avatar ? (
                    <Image
                      source={{ uri: getFullImageUrl(formData.avatar) }}
                      style={styles.avatarImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.avatarFallbackText}>{initials}</Text>
                    </View>
                  )}
                  {uploadingAvatar && (
                    <View style={styles.avatarLoadingOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  )}
                  <TouchableOpacity
                    style={styles.avatarEditBadge}
                    onPress={() => setShowPhotoModal(true)}
                    activeOpacity={0.8}
                    disabled={uploadingAvatar}
                    accessibilityLabel="Change profile photo"
                  >
                    <Ionicons name="camera" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>

                <View style={styles.avatarInfo}>
                  <Text style={styles.avatarTitle}>{formData.name || 'Your Profile'}</Text>
                  <Text style={styles.avatarSubtitle}>Upload a clear profile picture</Text>
                  <View style={styles.avatarBtnRow}>
                    <TouchableOpacity
                      style={styles.uploadPhotoBtn}
                      onPress={() => setShowPhotoModal(true)}
                      activeOpacity={0.8}
                      disabled={uploadingAvatar}
                    >
                      <Ionicons name="cloud-upload-outline" size={15} color="#1F5C52" style={{ marginRight: rs(6) }} />
                      <Text style={styles.uploadPhotoBtnText}>
                        {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
                      </Text>
                    </TouchableOpacity>
                    {formData.avatar ? (
                      <TouchableOpacity
                        style={styles.removePhotoBtn}
                        onPress={handleRemovePhoto}
                        activeOpacity={0.8}
                        disabled={uploadingAvatar}
                      >
                        <Text style={styles.removePhotoBtnText}>Remove</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Basic Details</Text>
              
              <View style={styles.formGroup}>
                <Text style={styles.label}>Full Name <Text style={styles.required}>*</Text></Text>
                <View style={[styles.inputContainer, errors.name && styles.inputError]}>
                  <Ionicons name="person-outline" size={rm(20)} color={errors.name ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    value={formData.name}
                    onChangeText={(text) => { setFormData({ ...formData, name: text }); setErrors({ ...errors, name: null }); }}
                    placeholder="Enter your full name"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
                {errors.name && <Text style={styles.errorText}>{errors.name}</Text>}
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Phone Number <Text style={styles.required}>*</Text></Text>
                <View style={[styles.inputContainer, errors.phone && styles.inputError]}>
                  <Ionicons name="call-outline" size={rm(20)} color={errors.phone ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    value={formData.phone}
                    onChangeText={(text) => { setFormData({ ...formData, phone: text }); setErrors({ ...errors, phone: null }); }}
                    placeholder="Enter your phone number"
                    placeholderTextColor="#94A3B8"
                    keyboardType="phone-pad"
                  />
                </View>
                {errors.phone && <Text style={styles.errorText}>{errors.phone}</Text>}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Physical Attributes</Text>
              
              <View style={styles.row}>
                <View style={[styles.formGroup, { flex: 1, marginRight: rs(8) }]}>
                  <Text style={styles.label}>Age</Text>
                  <View style={[styles.inputContainer, errors.age && styles.inputError]}>
                    <Ionicons name="calendar-outline" size={rm(20)} color={errors.age ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      value={formData.age}
                      onChangeText={(text) => { setFormData({ ...formData, age: text }); setErrors({ ...errors, age: null }); }}
                      placeholder="e.g. 28"
                      placeholderTextColor="#94A3B8"
                      keyboardType="numeric"
                    />
                  </View>
                  {errors.age && <Text style={styles.errorText}>{errors.age}</Text>}
                </View>
                <View style={[styles.formGroup, { flex: 1, marginLeft: rs(8) }]}>
                  <Text style={styles.label}>Gender</Text>
                  <View style={styles.inputContainer}>
                    <Ionicons name="male-female-outline" size={rm(20)} color="#94A3B8" style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      value={formData.gender}
                      onChangeText={(text) => setFormData({ ...formData, gender: text })}
                      placeholder="Male/Female"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                </View>
              </View>

              <View style={styles.row}>
                <View style={[styles.formGroup, { flex: 1, marginRight: rs(8) }]}>
                  <Text style={styles.label}>Height (cm)</Text>
                  <View style={[styles.inputContainer, errors.height && styles.inputError]}>
                    <Ionicons name="body-outline" size={rm(20)} color={errors.height ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      value={formData.height}
                      onChangeText={(text) => { setFormData({ ...formData, height: text }); setErrors({ ...errors, height: null }); }}
                      placeholder="e.g. 175"
                      placeholderTextColor="#94A3B8"
                      keyboardType="numeric"
                    />
                  </View>
                  {errors.height && <Text style={styles.errorText}>{errors.height}</Text>}
                </View>
                <View style={[styles.formGroup, { flex: 1, marginLeft: rs(8) }]}>
                  <Text style={styles.label}>Weight (kg)</Text>
                  <View style={[styles.inputContainer, errors.weight && styles.inputError]}>
                    <Ionicons name="barbell-outline" size={rm(20)} color={errors.weight ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      value={formData.weight}
                      onChangeText={(text) => { setFormData({ ...formData, weight: text }); setErrors({ ...errors, weight: null }); }}
                      placeholder="e.g. 70"
                      placeholderTextColor="#94A3B8"
                      keyboardType="numeric"
                    />
                  </View>
                  {errors.weight && <Text style={styles.errorText}>{errors.weight}</Text>}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Blood Group</Text>
                <View style={[styles.inputContainer, errors.bloodGroup && styles.inputError]}>
                  <Ionicons name="water-outline" size={rm(20)} color={errors.bloodGroup ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    value={formData.bloodGroup}
                    onChangeText={(text) => { setFormData({ ...formData, bloodGroup: text }); setErrors({ ...errors, bloodGroup: null }); }}
                    placeholder="e.g. O+"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
                {errors.bloodGroup && <Text style={styles.errorText}>{errors.bloodGroup}</Text>}
              </View>

              {fieldVisibility.showDlNo && (
                <View style={styles.formGroup}>
                  <Text style={styles.label}>Drug License No. (D.L. No.)</Text>
                  <View style={[styles.inputContainer, errors.dlNo && styles.inputError]}>
                    <Ionicons name="document-text-outline" size={rm(20)} color={errors.dlNo ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      value={formData.dlNo}
                      onChangeText={(text) => { setFormData({ ...formData, dlNo: text.slice(0, 50) }); setErrors({ ...errors, dlNo: null }); }}
                      placeholder="e.g. 20B/21B-DL12345"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                  {errors.dlNo && <Text style={styles.errorText}>{errors.dlNo}</Text>}
                </View>
              )}

              {fieldVisibility.showGstin && (
                <View style={styles.formGroup}>
                  <Text style={styles.label}>GSTIN</Text>
                  <View style={[styles.inputContainer, errors.gstin && styles.inputError]}>
                    <Ionicons name="receipt-outline" size={rm(20)} color={errors.gstin ? "#EF4444" : "#94A3B8"} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      value={formData.gstin}
                      onChangeText={(text) => {
                        const cleaned = text.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
                        setFormData({ ...formData, gstin: cleaned });
                        setErrors({ ...errors, gstin: null });
                      }}
                      placeholder="e.g. 07AAAAA0000A1Z5"
                      placeholderTextColor="#94A3B8"
                      autoCapitalize="characters"
                      maxLength={15}
                    />
                  </View>
                  {errors.gstin && <Text style={styles.errorText}>{errors.gstin}</Text>}
                </View>
              )}
            </View>

          </ScrollView>
        )}
      </KeyboardAvoidingView>

      {!loading && (
        <View style={styles.footer}>
          <TouchableOpacity 
            style={styles.saveBtn} 
            onPress={handleSave} 
            disabled={saving}
            activeOpacity={0.8}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.saveBtnText}>Save Changes</Text>
            )}
          </TouchableOpacity>
        </View>
      )}
      {/* ── PHOTO ACTION MODAL ── */}
      <Modal
        visible={showPhotoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPhotoModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowPhotoModal(false)}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Profile Photo</Text>
            
            <TouchableOpacity
              style={styles.modalOption}
              onPress={handleTakePhoto}
              activeOpacity={0.7}
            >
              <View style={[styles.modalOptionIcon, { backgroundColor: '#EAF4F2' }]}>
                <Ionicons name="camera" size={20} color="#1F5C52" />
              </View>
              <Text style={styles.modalOptionText}>Take Photo</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalOption}
              onPress={handlePickFromGallery}
              activeOpacity={0.7}
            >
              <View style={[styles.modalOptionIcon, { backgroundColor: '#EFF6FF' }]}>
                <Ionicons name="images" size={20} color="#3B82F6" />
              </View>
              <Text style={styles.modalOptionText}>Choose from Gallery</Text>
            </TouchableOpacity>

            {formData.avatar ? (
              <TouchableOpacity
                style={styles.modalOption}
                onPress={handleRemovePhoto}
                activeOpacity={0.7}
              >
                <View style={[styles.modalOptionIcon, { backgroundColor: '#FEE2E2' }]}>
                  <Ionicons name="trash-outline" size={20} color="#EF4444" />
                </View>
                <Text style={[styles.modalOptionText, { color: '#EF4444' }]}>Remove Photo</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => setShowPhotoModal(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: rv(12),
    backgroundColor: '#F8FAFC',
  },
  backBtn: { 
    width: rs(40), 
    height: rs(40), 
    borderRadius: 999, 
    backgroundColor: '#FFFFFF', 
    alignItems: 'center', 
    justifyContent: 'center', 
    marginRight: rs(12), 
    shadowColor: '#000', 
    shadowOffset: { width: 0, height: 2 }, 
    shadowOpacity: 0.05, 
    shadowRadius: 8, 
    elevation: 2 
  },
  headerTitle: { 
    flex: 1, 
    fontSize: rm(22), 
    fontWeight: '800', 
    color: '#0F172A', 
    letterSpacing: -0.5 
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  scrollContent: { padding: spacing.md, paddingBottom: rv(100) },
  card: {
    backgroundColor: '#fff',
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: rv(16),
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: rm(16),
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: rv(16),
  },
  formGroup: { marginBottom: rv(16) },
  label: { fontSize: rm(13), fontWeight: '600', color: '#64748B', marginBottom: rv(6) },
  required: { color: '#EF4444' },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: radius.md,
    paddingHorizontal: rv(12),
  },
  inputError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  inputIcon: {
    marginRight: rs(8),
  },
  input: {
    flex: 1,
    paddingVertical: rv(14),
    fontSize: rm(15),
    color: '#0F172A',
  },
  errorText: {
    color: '#EF4444',
    fontSize: rm(12),
    marginTop: rv(4),
    marginLeft: rs(4),
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  footer: {
    padding: spacing.md,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  saveBtn: {
    backgroundColor: '#1F5C52',
    paddingVertical: rv(16),
    borderRadius: radius.md,
    alignItems: 'center',
    shadowColor: '#1F5C52',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: rm(16) },

  /* ── Avatar Section Styles ── */
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    width: rs(76),
    height: rs(76),
    borderRadius: rs(38),
    position: 'relative',
    backgroundColor: '#EAF4F2',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: rs(38),
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: rs(38),
    backgroundColor: '#1F5C52',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackText: {
    fontSize: rm(26),
    fontWeight: '800',
    color: '#FFFFFF',
  },
  avatarLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: rs(38),
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: rs(28),
    height: rs(28),
    borderRadius: rs(14),
    backgroundColor: '#0c888d',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  avatarInfo: {
    flex: 1,
    marginLeft: rs(16),
  },
  avatarTitle: {
    fontSize: rm(16),
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: rv(2),
  },
  avatarSubtitle: {
    fontSize: rm(12),
    color: '#64748B',
    marginBottom: rv(10),
  },
  avatarBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: rs(8),
  },
  uploadPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4F2',
    paddingHorizontal: rs(12),
    paddingVertical: rv(6),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#C7E4DF',
  },
  uploadPhotoBtnText: {
    fontSize: rm(12.5),
    fontWeight: '700',
    color: '#1F5C52',
  },
  removePhotoBtn: {
    paddingHorizontal: rs(10),
    paddingVertical: rv(6),
    borderRadius: radius.md,
  },
  removePhotoBtnText: {
    fontSize: rm(12.5),
    fontWeight: '600',
    color: '#EF4444',
  },

  /* ── Photo Modal Styles ── */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: rv(12),
    paddingBottom: rv(34),
  },
  modalHandle: {
    width: rs(40),
    height: rv(4),
    borderRadius: rv(2),
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: rv(16),
  },
  modalTitle: {
    fontSize: rm(18),
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: rv(16),
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: rv(12),
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalOptionIcon: {
    width: rs(40),
    height: rs(40),
    borderRadius: rs(20),
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: rs(14),
  },
  modalOptionText: {
    fontSize: rm(15),
    fontWeight: '600',
    color: '#1E293B',
  },
  modalCancelBtn: {
    marginTop: rv(16),
    paddingVertical: rv(14),
    borderRadius: radius.lg,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: rm(15),
    fontWeight: '700',
    color: '#475569',
  },
});
