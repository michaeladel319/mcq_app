import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { scanAnswerSheet } from '../services/api';
import { loadAnswerKeys } from '../storage/answerKeysStorage';

export default function ScanExamScreen({ navigation, route }) {
  const examId = route.params?.examId || null;
  const examName = route.params?.examName || null;
  const totalQuestions = route.params?.totalQuestions || null;

  const cameraRef = useRef(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [selectedImage, setSelectedImage] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    if (examName) {
      navigation.setOptions({ title: `Scan • ${examName}` });
    }
  }, [examName, navigation]);

  const handleCapture = async () => {
    if (!cameraRef.current) return;
    setErrorMessage(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9,
      });
      if (photo?.uri) {
        setSelectedImage({ uri: photo.uri, mimeType: 'image/jpeg' });
      }
    } catch (_err) {
      Alert.alert('Camera Error', 'Failed to capture photo. Please try again.');
    }
  };

  const handlePickFromGallery = async () => {
    setErrorMessage(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.95,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setSelectedImage({
          uri: asset.uri,
          mimeType: asset.mimeType || 'image/jpeg',
        });
      }
    } catch (_err) {
      Alert.alert('Gallery Error', 'Could not pick image from gallery.');
    }
  };

  const handleGradeSheet = async () => {
    if (!selectedImage) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      if (examId) {
        const result = await scanAnswerSheet({
          imageUri: selectedImage.uri,
          mimeType: selectedImage.mimeType,
          examId,
        });
        setSubmitting(false);
        navigation.replace('StudentReview', {
          examId,
          examName,
          totalQuestions,
          scanResult: result,
          imageUri: selectedImage.uri,
        });
        return;
      }

      const answerKeys = await loadAnswerKeys();
      if (answerKeys.length === 0) {
        setSubmitting(false);
        Alert.alert(
          'No Answer Keys',
          'Please create at least one Answer Key before scanning an exam.',
          [{ text: 'Go to Answer Keys', onPress: () => navigation.navigate('AnswerKeys', {}) }]
        );
        return;
      }

      const result = await scanAnswerSheet({
        imageUri: selectedImage.uri,
        mimeType: selectedImage.mimeType,
        answerKeys,
      });

      setSubmitting(false);
      navigation.navigate('Results', { scanResult: result });
    } catch (err) {
      setSubmitting(false);
      setErrorMessage(err.message || 'Processing failed. Please retake the photo.');
    }
  };

  const handleRetake = () => {
    setSelectedImage(null);
    setErrorMessage(null);
  };

  if (selectedImage) {
    return (
      <View style={styles.previewContainer}>
        <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="contain" />

        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorTitle}>Scan Could Not Be Graded</Text>
            <Text style={styles.errorBody}>{errorMessage}</Text>
          </View>
        ) : null}

        {submitting ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.loadingText}>Running OCR & OMR grading on backend...</Text>
          </View>
        ) : (
          <View style={styles.previewActions}>
            <TouchableOpacity style={styles.retakeBtn} onPress={handleRetake}>
              <Text style={styles.retakeText}>Retake</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.confirmBtn} onPress={handleGradeSheet}>
              <Text style={styles.confirmText}>Process & Review</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {permission?.granted ? (
        <View style={styles.cameraWrapper}>
          <CameraView ref={cameraRef} style={styles.camera} facing="back">
            <View style={styles.guideOverlay}>
              <View style={[styles.cornerMarker, styles.topLeft]} />
              <View style={[styles.cornerMarker, styles.topRight]} />
              <View style={[styles.cornerMarker, styles.bottomLeft]} />
              <View style={[styles.cornerMarker, styles.bottomRight]} />
              <View style={styles.tipBanner}>
                <Text style={styles.tipText}>
                  Align all 4 black corner squares inside the frame
                </Text>
              </View>
            </View>
          </CameraView>

          <View style={styles.controlsBar}>
            <TouchableOpacity style={styles.galleryBtn} onPress={handlePickFromGallery}>
              <Text style={styles.galleryBtnText}>Gallery</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.shutterOuter} onPress={handleCapture}>
              <View style={styles.shutterInner} />
            </TouchableOpacity>

            <View style={{ width: 76 }} />
          </View>
        </View>
      ) : (
        <View style={styles.permissionBox}>
          <Text style={styles.permTitle}>Camera Permission Needed</Text>
          <Text style={styles.permDesc}>
            Allow camera access to scan printed answer sheets, or pick an existing photo from
            your gallery.
          </Text>
          <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
            <Text style={styles.permBtnText}>Grant Camera Access</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.galleryAltBtn} onPress={handlePickFromGallery}>
            <Text style={styles.galleryAltText}>Select Image from Gallery</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  cameraWrapper: { flex: 1 },
  camera: { flex: 1 },
  guideOverlay: {
    flex: 1,
    margin: 26,
    position: 'relative',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  cornerMarker: { position: 'absolute', width: 28, height: 28, borderColor: '#38BDF8' },
  topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4 },
  topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4 },
  bottomLeft: { bottom: 48, left: 0, borderBottomWidth: 4, borderLeftWidth: 4 },
  bottomRight: { bottom: 48, right: 0, borderBottomWidth: 4, borderRightWidth: 4 },
  tipBanner: {
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 8,
  },
  tipText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
  controlsBar: {
    height: 112,
    backgroundColor: '#0F172A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 20,
  },
  galleryBtn: {
    width: 76,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  galleryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  shutterOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFFFFF' },
  permissionBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    backgroundColor: '#F8FAFC',
  },
  permTitle: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginBottom: 8 },
  permDesc: { fontSize: 14, color: '#475569', textAlign: 'center', marginBottom: 20, lineHeight: 20 },
  permBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 10,
    marginBottom: 12,
  },
  permBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  galleryAltBtn: { paddingHorizontal: 20, paddingVertical: 10 },
  galleryAltText: { color: '#2563EB', fontWeight: '700', fontSize: 14 },
  previewContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
    padding: 14,
    justifyContent: 'space-between',
  },
  previewImage: { flex: 1, borderRadius: 12, backgroundColor: '#020617' },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
  },
  errorTitle: { color: '#991B1B', fontWeight: '800', fontSize: 14, marginBottom: 4 },
  errorBody: { color: '#7F1D1D', fontSize: 13, lineHeight: 18 },
  loadingBox: { paddingVertical: 20, alignItems: 'center', gap: 10 },
  loadingText: { color: '#E2E8F0', fontSize: 14, fontWeight: '600' },
  previewActions: { flexDirection: 'row', gap: 12, marginTop: 14, marginBottom: 8 },
  retakeBtn: {
    flex: 1,
    backgroundColor: '#334155',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  retakeText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  confirmBtn: {
    flex: 2,
    backgroundColor: '#16A34A',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  confirmText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
