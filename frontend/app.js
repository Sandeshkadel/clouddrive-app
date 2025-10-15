import { auth, db, storage, functions } from './firebase-config.js';
import { 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut,
    sendEmailVerification,
    updatePassword,
    onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js';

import {
    collection,
    doc,
    getDoc,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    limit,
    onSnapshot,
    serverTimestamp
} from 'https://www.gstatic.com/firebasejs/9.22.0/firebase-firestore.js';

import {
    ref,
    uploadBytesResumable,
    getDownloadURL,
    deleteObject,
    listAll
} from 'https://www.gstatic.com/firebasejs/9.22.0/firebase-storage.js';

import {
    httpsCallable
} from 'https://www.gstatic.com/firebasejs/9.22.0/firebase-functions.js';

class CloudStorageApp {
    constructor() {
        this.currentUser = null;
        this.currentFolderId = 'root';
        this.files = [];
        this.folders = [];
        this.uploadQueue = [];
        this.isUploading = false;
        
        this.init();
    }

    init() {
        this.setupEventListeners();
        this.initializeBootScreen();
        this.checkAuthState();
    }

    setupEventListeners() {
        // Auth navigation
        document.querySelector('.signup-link').addEventListener('click', (e) => {
            e.preventDefault();
            this.showSignupPage();
        });

        document.querySelector('.login-link').addEventListener('click', (e) => {
            e.preventDefault();
            this.showLoginPage();
        });

        document.querySelector('.forgot-password-btn').addEventListener('click', (e) => {
            e.preventDefault();
            this.showForgotPasswordPage();
        });

        document.querySelector('.back-to-login').addEventListener('click', (e) => {
            e.preventDefault();
            this.showLoginPage();
        });

        // Forms
        document.getElementById('loginForm').addEventListener('submit', (e) => this.handleLogin(e));
        document.getElementById('signupForm').addEventListener('submit', (e) => this.handleSignup(e));
        document.getElementById('forgotPasswordForm').addEventListener('submit', (e) => this.handleForgotPassword(e));

        // File operations
        document.getElementById('uploadButton').addEventListener('click', () => this.openFilePicker());
        document.getElementById('emptyUploadButton').addEventListener('click', () => this.openFilePicker());
        document.getElementById('createFolderButton').addEventListener('click', () => this.showCreateFolderModal());
        document.getElementById('fileInput').addEventListener('change', (e) => this.handleFileSelect(e));
        
        // View toggles
        document.querySelectorAll('.view-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.toggleView(e.target.dataset.view));
        });

        // Navigation
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                this.handleNavigation(e.target.dataset.view);
            });
        });

        // User menu
        document.getElementById('userMenuButton').addEventListener('click', () => this.toggleUserMenu());
        document.getElementById('logoutButton').addEventListener('click', (e) => this.handleLogout(e));

        // Search and sort
        document.getElementById('searchInput').addEventListener('input', (e) => this.handleSearch(e.target.value));
        document.getElementById('sortSelect').addEventListener('change', (e) => this.handleSort(e.target.value));

        // Click outside user menu to close
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.user-menu')) {
                document.getElementById('userDropdown').classList.add('hidden');
            }
        });
    }

    initializeBootScreen() {
        const bootScreen = document.getElementById('bootScreen');
        const skipButton = document.getElementById('skipBoot');
        
        // Show skip button after 3 seconds
        setTimeout(() => {
            skipButton.classList.remove('hidden');
        }, 3000);

        skipButton.addEventListener('click', () => {
            bootScreen.style.display = 'none';
            this.showAuthPages();
        });

        // Auto-hide after 5 seconds
        setTimeout(() => {
            bootScreen.style.display = 'none';
            this.showAuthPages();
        }, 5000);
    }

    showAuthPages() {
        document.getElementById('authPages').classList.remove('hidden');
        this.showLoginPage();
    }

    showLoginPage() {
        document.getElementById('loginPage').classList.remove('hidden');
        document.getElementById('signupPage').classList.add('hidden');
        document.getElementById('forgotPasswordPage').classList.add('hidden');
    }

    showSignupPage() {
        document.getElementById('loginPage').classList.add('hidden');
        document.getElementById('signupPage').classList.remove('hidden');
        document.getElementById('forgotPasswordPage').classList.add('hidden');
        
        this.setupSignupValidation();
    }

    showForgotPasswordPage() {
        document.getElementById('loginPage').classList.add('hidden');
        document.getElementById('signupPage').classList.add('hidden');
        document.getElementById('forgotPasswordPage').classList.remove('hidden');
    }

    setupSignupValidation() {
        const emailInput = document.getElementById('signupEmail');
        const confirmEmailInput = document.getElementById('confirmEmail');
        const passwordInput = document.getElementById('signupPassword');
        const confirmPasswordInput = document.getElementById('confirmPassword');

        // Email matching validation
        confirmEmailInput.addEventListener('input', () => {
            this.validateEmailMatch(emailInput.value, confirmEmailInput.value);
        });

        // Password strength and matching
        passwordInput.addEventListener('input', () => {
            this.updatePasswordStrength(passwordInput.value);
        });

        confirmPasswordInput.addEventListener('input', () => {
            this.validatePasswordMatch(passwordInput.value, confirmPasswordInput.value);
        });
    }

    validateEmailMatch(email, confirmEmail) {
        const errorElement = document.getElementById('confirmEmailError');
        
        if (email !== confirmEmail && confirmEmail !== '') {
            errorElement.textContent = 'Emails do not match';
            errorElement.classList.remove('hidden');
            confirmEmailInput.classList.add('error');
        } else {
            errorElement.classList.add('hidden');
            confirmEmailInput.classList.remove('error');
        }
    }

    updatePasswordStrength(password) {
        const strengthBar = document.querySelector('.strength-bar');
        const strengthText = document.querySelector('.strength-text');
        
        let strength = 0;
        let feedback = '';

        if (password.length >= 8) strength++;
        if (password.match(/[a-z]/) && password.match(/[A-Z]/)) strength++;
        if (password.match(/\d/)) strength++;
        if (password.match(/[^a-zA-Z\d]/)) strength++;

        switch (strength) {
            case 0:
                feedback = 'Very Weak';
                strengthBar.style.width = '25%';
                strengthBar.style.background = '#ef4444';
                break;
            case 1:
                feedback = 'Weak';
                strengthBar.style.width = '25%';
                strengthBar.style.background = '#f97316';
                break;
            case 2:
                feedback = 'Fair';
                strengthBar.style.width = '50%';
                strengthBar.style.background = '#eab308';
                break;
            case 3:
                feedback = 'Good';
                strengthBar.style.width = '75%';
                strengthBar.style.background = '#84cc16';
                break;
            case 4:
                feedback = 'Strong';
                strengthBar.style.width = '100%';
                strengthBar.style.background = '#22c55e';
                break;
        }

        strengthText.textContent = feedback;
    }

    validatePasswordMatch(password, confirmPassword) {
        const errorElement = document.getElementById('confirmPasswordError');
        
        if (password !== confirmPassword && confirmPassword !== '') {
            errorElement.textContent = 'Passwords do not match';
            errorElement.classList.remove('hidden');
            confirmPasswordInput.classList.add('error');
        } else {
            errorElement.classList.add('hidden');
            confirmPasswordInput.classList.remove('error');
        }
    }

    async handleSignup(e) {
        e.preventDefault();
        
        const email = document.getElementById('signupEmail').value;
        const confirmEmail = document.getElementById('confirmEmail').value;
        const password = document.getElementById('signupPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;

        // Validate inputs
        if (email !== confirmEmail) {
            this.showToast('Emails do not match', 'error');
            return;
        }

        if (password !== confirmPassword) {
            this.showToast('Passwords do not match', 'error');
            return;
        }

        if (password.length < 6) {
            this.showToast('Password must be at least 6 characters', 'error');
            return;
        }

        try {
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            this.currentUser = userCredential.user;

            // Create user document in Firestore
            await this.createUserDocument(this.currentUser.uid, email);
            
            // Send email verification
            await sendEmailVerification(this.currentUser);
            
            this.showToast('Account created successfully! Please check your email for verification.', 'success');
            this.showDashboard();
            
        } catch (error) {
            console.error('Signup error:', error);
            this.showToast(this.getAuthErrorMessage(error), 'error');
        }
    }

    async handleLogin(e) {
        e.preventDefault();
        
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;
        const rememberMe = document.getElementById('remember-me').checked;

        try {
            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            this.currentUser = userCredential.user;
            
            this.showToast('Welcome back!', 'success');
            this.showDashboard();
            
        } catch (error) {
            console.error('Login error:', error);
            this.showToast(this.getAuthErrorMessage(error), 'error');
        }
    }

    async handleForgotPassword(e) {
        e.preventDefault();
        
        const email = document.getElementById('forgotEmail').value;
        
        try {
            const resetPassword = httpsCallable(functions, 'resetPassword');
            const result = await resetPassword({ email });
            
            this.showToast('New password sent to your email!', 'success');
            this.showLoginPage();
            
        } catch (error) {
            console.error('Forgot password error:', error);
            this.showToast('Error sending password reset email', 'error');
        }
    }

    async handleLogout(e) {
        e.preventDefault();
        
        try {
            await signOut(auth);
            this.currentUser = null;
            this.showLoginPage();
            this.showToast('Signed out successfully', 'success');
        } catch (error) {
            console.error('Logout error:', error);
            this.showToast('Error signing out', 'error');
        }
    }

    checkAuthState() {
        onAuthStateChanged(auth, (user) => {
            if (user) {
                this.currentUser = user;
                this.showDashboard();
            } else {
                this.showAuthPages();
            }
        });
    }

    async showDashboard() {
        document.getElementById('authPages').classList.add('hidden');
        document.getElementById('dashboard').classList.remove('hidden');
        
        await this.loadUserData();
        this.setupFileListeners();
        this.updateStorageUsage();
    }

    async loadUserData() {
        if (!this.currentUser) return;

        // Update UI with user info
        document.getElementById('userEmail').textContent = this.currentUser.email;
        document.getElementById('userAvatar').src = `https://ui-avatars.com/api/?name=${encodeURIComponent(this.currentUser.email)}&background=6366f1&color=fff`;

        // Check admin status
        const userDoc = await getDoc(doc(db, 'users', this.currentUser.uid));
        if (userDoc.exists() && userDoc.data().isAdmin) {
            document.getElementById('adminLink').style.display = 'block';
        }
    }

    setupFileListeners() {
        // Listen for files in current folder
        const filesQuery = query(
            collection(db, 'files'),
            where('userId', '==', this.currentUser.uid),
            where('folderId', '==', this.currentFolderId),
            orderBy('createdAt', 'desc')
        );

        this.unsubscribeFiles = onSnapshot(filesQuery, (snapshot) => {
            this.files = [];
            snapshot.forEach(doc => {
                this.files.push({ id: doc.id, ...doc.data() });
            });
            this.renderFiles();
        });

        // Listen for folders
        const foldersQuery = query(
            collection(db, 'folders'),
            where('userId', '==', this.currentUser.uid),
            where('parentId', '==', this.currentFolderId),
            orderBy('name')
        );

        this.unsubscribeFolders = onSnapshot(foldersQuery, (snapshot) => {
            this.folders = [];
            snapshot.forEach(doc => {
                this.folders.push({ id: doc.id, ...doc.data() });
            });
            this.renderFiles();
        });
    }

    renderFiles() {
        const fileGrid = document.getElementById('fileGrid');
        const fileList = document.getElementById('fileList');
        const emptyState = document.getElementById('emptyState');
        const loadingState = document.getElementById('loadingState');

        loadingState.classList.add('hidden');

        if (this.files.length === 0 && this.folders.length === 0) {
            emptyState.classList.remove('hidden');
            fileGrid.innerHTML = '';
            fileList.innerHTML = '';
            return;
        }

        emptyState.classList.add('hidden');

        // Render grid view
        fileGrid.innerHTML = '';
        
        // Add folders first
        this.folders.forEach(folder => {
            fileGrid.appendChild(this.createFolderCard(folder));
        });

        // Add files
        this.files.forEach(file => {
            fileGrid.appendChild(this.createFileCard(file));
        });

        // Render list view
        fileList.innerHTML = '';
        
        this.folders.forEach(folder => {
            fileList.appendChild(this.createFolderListItem(folder));
        });

        this.files.forEach(file => {
            fileList.appendChild(this.createFileListItem(file));
        });
    }

    createFolderCard(folder) {
        const div = document.createElement('div');
        div.className = 'file-card folder-card';
        div.innerHTML = `
            <div class="file-thumbnail">
                <i class="fas fa-folder file-icon text-yellow-400"></i>
            </div>
            <div class="file-info">
                <div class="file-name">${this.escapeHtml(folder.name)}</div>
                <div class="file-meta">Folder</div>
            </div>
        `;
        
        div.addEventListener('click', () => this.navigateToFolder(folder.id, folder.name));
        div.addEventListener('contextmenu', (e) => this.showContextMenu(e, folder, 'folder'));
        
        return div;
    }

    createFileCard(file) {
        const div = document.createElement('div');
        div.className = 'file-card';
        
        const icon = this.getFileIcon(file.mimeType);
        const size = this.formatFileSize(file.sizeBytes);
        const date = this.formatDate(file.createdAt?.toDate());
        
        div.innerHTML = `
            <div class="file-thumbnail">
                ${file.thumbnailUrl ? 
                    `<img src="${file.thumbnailUrl}" alt="${file.name}" class="w-full h-full object-cover">` :
                    `<i class="${icon} file-icon"></i>`
                }
            </div>
            <div class="file-info">
                <div class="file-name">${this.escapeHtml(file.name)}</div>
                <div class="file-meta">${size} • ${date}</div>
            </div>
        `;
        
        div.addEventListener('click', () => this.previewFile(file));
        div.addEventListener('contextmenu', (e) => this.showContextMenu(e, file, 'file'));
        
        return div;
    }

    createFolderListItem(folder) {
        const div = document.createElement('div');
        div.className = 'file-list-item';
        div.innerHTML = `
            <div class="flex items-center flex-1 min-w-0">
                <i class="fas fa-folder text-yellow-400 text-xl mr-4"></i>
                <div class="flex-1 min-w-0">
                    <div class="file-name">${this.escapeHtml(folder.name)}</div>
                </div>
            </div>
            <div class="text-gray-500 text-sm">Folder</div>
            <div class="text-gray-500 text-sm w-32 text-right">-</div>
            <div class="text-gray-500 text-sm w-32 text-right">${this.formatDate(folder.createdAt?.toDate())}</div>
            <div class="w-20 text-right">
                <button class="text-gray-400 hover:text-gray-600 transition-colors">
                    <i class="fas fa-ellipsis-v"></i>
                </button>
            </div>
        `;
        
        div.addEventListener('click', () => this.navigateToFolder(folder.id, folder.name));
        
        return div;
    }

    createFileListItem(file) {
        const div = document.createElement('div');
        div.className = 'file-list-item';
        
        const icon = this.getFileIcon(file.mimeType);
        const size = this.formatFileSize(file.sizeBytes);
        const date = this.formatDate(file.createdAt?.toDate());
        
        div.innerHTML = `
            <div class="flex items-center flex-1 min-w-0">
                <i class="${icon} text-gray-400 text-xl mr-4"></i>
                <div class="flex-1 min-w-0">
                    <div class="file-name">${this.escapeHtml(file.name)}</div>
                </div>
            </div>
            <div class="text-gray-500 text-sm">${file.mimeType || 'File'}</div>
            <div class="text-gray-500 text-sm w-32 text-right">${size}</div>
            <div class="text-gray-500 text-sm w-32 text-right">${date}</div>
            <div class="w-20 text-right">
                <button class="text-gray-400 hover:text-gray-600 transition-colors file-actions-btn">
                    <i class="fas fa-ellipsis-v"></i>
                </button>
            </div>
        `;
        
        div.addEventListener('click', () => this.previewFile(file));
        
        return div;
    }

    getFileIcon(mimeType) {
        if (!mimeType) return 'fas fa-file file-icon';
        
        if (mimeType.startsWith('image/')) return 'fas fa-file-image text-green-500';
        if (mimeType.startsWith('video/')) return 'fas fa-file-video text-purple-500';
        if (mimeType.startsWith('audio/')) return 'fas fa-file-audio text-blue-500';
        if (mimeType.includes('pdf')) return 'fas fa-file-pdf text-red-500';
        if (mimeType.includes('word') || mimeType.includes('document')) return 'fas fa-file-word text-blue-600';
        if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) return 'fas fa-file-excel text-green-600';
        if (mimeType.includes('zip') || mimeType.includes('compressed')) return 'fas fa-file-archive text-yellow-600';
        
        return 'fas fa-file text-gray-400';
    }

    formatFileSize(bytes) {
        if (!bytes) return '0 B';
        
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return Math.round(bytes / Math.pow(1024, i) * 100) / 100 + ' ' + sizes[i];
    }

    formatDate(date) {
        if (!date) return '';
        return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
    }

    escapeHtml(unsafe) {
        return unsafe
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    openFilePicker() {
        document.getElementById('fileInput').click();
    }

    async handleFileSelect(event) {
        const files = Array.from(event.target.files);
        
        if (files.length === 0) return;

        // Check quota before uploading
        const userDoc = await getDoc(doc(db, 'users', this.currentUser.uid));
        const userData = userDoc.data();
        const usedBytes = userData.usedBytes || 0;
        const totalBytes = 15 * 1024 * 1024 * 1024; // 15 GB
        const remainingBytes = totalBytes - usedBytes;

        // Check individual file sizes
        for (const file of files) {
            if (file.size > 1024 * 1024 * 1024) { // 1 GB
                this.showToast(`File "${file.name}" exceeds 1 GB limit`, 'error');
                return;
            }
        }

        // Check total upload size
        const totalUploadSize = files.reduce((sum, file) => sum + file.size, 0);
        if (totalUploadSize > remainingBytes) {
            this.showToast('Not enough storage space', 'error');
            return;
        }

        // Check if remaining space is too low (1% threshold)
        const threshold = totalBytes * 0.01; // 153.6 MB
        if (remainingBytes - totalUploadSize < threshold) {
            this.showToast('Upload would exceed storage quota', 'warning');
            return;
        }

        // Add files to upload queue
        this.uploadQueue.push(...files);
        this.processUploadQueue();
    }

    async processUploadQueue() {
        if (this.isUploading || this.uploadQueue.length === 0) return;

        this.isUploading = true;
        const file = this.uploadQueue.shift();

        try {
            await this.uploadFile(file);
        } catch (error) {
            console.error('Upload error:', error);
            this.showToast(`Failed to upload ${file.name}`, 'error');
        }

        this.isUploading = false;
        
        // Process next file
        if (this.uploadQueue.length > 0) {
            setTimeout(() => this.processUploadQueue(), 100);
        }
    }

    async uploadFile(file) {
        const fileId = this.generateId();
        const filePath = `users/${this.currentUser.uid}/files/${fileId}_${file.name}`;
        const fileRef = ref(storage, filePath);

        // Create upload task
        const uploadTask = uploadBytesResumable(fileRef, file);

        // Create file metadata
        const fileData = {
            fileId,
            userId: this.currentUser.uid,
            folderId: this.currentFolderId,
            name: file.name,
            sizeBytes: file.size,
            mimeType: file.type,
            storagePath: filePath,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        };

        // Show upload progress
        this.showUploadProgress(file, uploadTask);

        // Wait for upload to complete
        await uploadTask;

        // Get download URL
        const downloadURL = await getDownloadURL(fileRef);
        fileData.downloadURL = downloadURL;

        // Save to Firestore
        await addDoc(collection(db, 'files'), fileData);

        this.showToast(`"${file.name}" uploaded successfully`, 'success');
    }

    showUploadProgress(file, uploadTask) {
        // Create progress element
        const progressDiv = document.createElement('div');
        progressDiv.className = 'fixed bottom-4 right-4 bg-white rounded-lg shadow-lg p-4 min-w-64';
        progressDiv.innerHTML = `
            <div class="flex items-center justify-between mb-2">
                <span class="text-sm font-medium truncate flex-1 mr-2">${file.name}</span>
                <button class="text-gray-400 hover:text-gray-600 cancel-upload">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="progress-bar">
                <div class="progress-fill" style="width: 0%"></div>
            </div>
            <div class="text-xs text-gray-500 mt-1 text-right">0%</div>
        `;

        document.body.appendChild(progressDiv);

        // Update progress
        uploadTask.on('state_changed',
            (snapshot) => {
                const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                progressDiv.querySelector('.progress-fill').style.width = progress + '%';
                progressDiv.querySelector('.text-xs').textContent = Math.round(progress) + '%';
            },
            (error) => {
                console.error('Upload failed:', error);
                progressDiv.remove();
                this.showToast(`Upload failed: ${file.name}`, 'error');
            },
            () => {
                setTimeout(() => {
                    progressDiv.remove();
                }, 1000);
            }
        );

        // Cancel upload
        progressDiv.querySelector('.cancel-upload').addEventListener('click', () => {
            uploadTask.cancel();
            progressDiv.remove();
            this.showToast(`Upload cancelled: ${file.name}`, 'info');
        });
    }

    async createUserDocument(uid, email) {
        const userData = {
            email,
            createdAt: serverTimestamp(),
            usedBytes: 0,
            totalBytes: 15 * 1024 * 1024 * 1024, // 15 GB
            isAdmin: false
        };

        await setDoc(doc(db, 'users', uid), userData);
    }

    async updateStorageUsage() {
        if (!this.currentUser) return;

        const userDoc = await getDoc(doc(db, 'users', this.currentUser.uid));
        if (userDoc.exists()) {
            const userData = userDoc.data();
            const usedBytes = userData.usedBytes || 0;
            const totalBytes = userData.totalBytes;
            const percentage = (usedBytes / totalBytes) * 100;

            document.getElementById('storageUsed').textContent = this.formatFileSize(usedBytes);
            
            const progressBar = document.getElementById('storageProgress');
            progressBar.style.width = percentage + '%';

            if (percentage > 90) {
                progressBar.className = 'storage-progress danger';
            } else if (percentage > 75) {
                progressBar.className = 'storage-progress warning';
            } else {
                progressBar.className = 'storage-progress';
            }
        }
    }

    navigateToFolder(folderId, folderName) {
        this.currentFolderId = folderId;
        
        // Update breadcrumb
        const breadcrumb = document.getElementById('breadcrumb');
        const newCrumb = document.createElement('button');
        newCrumb.className = 'breadcrumb-item';
        newCrumb.textContent = folderName;
        newCrumb.dataset.folderId = folderId;
        newCrumb.addEventListener('click', () => {
            // Remove all breadcrumbs after this one
            let found = false;
            Array.from(breadcrumb.children).forEach(child => {
                if (found) child.remove();
                if (child === newCrumb) found = true;
            });
            this.navigateToFolder(folderId, folderName);
        });
        
        breadcrumb.appendChild(newCrumb);

        // Refresh files and folders
        if (this.unsubscribeFiles) this.unsubscribeFiles();
        if (this.unsubscribeFolders) this.unsubscribeFolders();
        this.setupFileListeners();
    }

    toggleView(view) {
        document.querySelectorAll('.view-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.view === view);
        });

        if (view === 'grid') {
            document.getElementById('fileGrid').classList.remove('hidden');
            document.getElementById('fileList').classList.add('hidden');
        } else {
            document.getElementById('fileGrid').classList.add('hidden');
            document.getElementById('fileList').classList.remove('hidden');
        }
    }

    toggleUserMenu() {
        document.getElementById('userDropdown').classList.toggle('hidden');
    }

    showContextMenu(event, item, type) {
        event.preventDefault();
        // Implement context menu for file/folder actions
    }

    previewFile(file) {
        // Implement file preview modal
        if (file.mimeType.startsWith('image/')) {
            this.showImagePreview(file);
        } else if (file.mimeType.startsWith('video/')) {
            this.showVideoPreview(file);
        } else {
            this.downloadFile(file);
        }
    }

    showImagePreview(file) {
        // Implement image preview modal
        this.showToast(`Previewing: ${file.name}`, 'info');
    }

    showVideoPreview(file) {
        // Implement video preview modal
        this.showToast(`Previewing: ${file.name}`, 'info');
    }

    async downloadFile(file) {
        try {
            const url = await getDownloadURL(ref(storage, file.storagePath));
            const a = document.createElement('a');
            a.href = url;
            a.download = file.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            this.showToast(`Downloading: ${file.name}`, 'success');
        } catch (error) {
            console.error('Download error:', error);
            this.showToast('Download failed', 'error');
        }
    }

    showCreateFolderModal() {
        // Implement create folder modal
        const folderName = prompt('Enter folder name:');
        if (folderName && folderName.trim()) {
            this.createFolder(folderName.trim());
        }
    }

    async createFolder(name) {
        try {
            const folderData = {
                name,
                userId: this.currentUser.uid,
                parentId: this.currentFolderId,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };

            await addDoc(collection(db, 'folders'), folderData);
            this.showToast(`Folder "${name}" created`, 'success');
        } catch (error) {
            console.error('Create folder error:', error);
            this.showToast('Failed to create folder', 'error');
        }
    }

    handleSearch(query) {
        // Implement search functionality
        console.log('Search:', query);
    }

    handleSort(criteria) {
        // Implement sorting
        console.log('Sort by:', criteria);
    }

    handleNavigation(view) {
        // Implement navigation between different views
        console.log('Navigate to:', view);
    }

    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type} animate-slideIn`;
        toast.innerHTML = `
            <div class="flex items-center">
                <i class="fas fa-${this.getToastIcon(type)} mr-2"></i>
                <span>${message}</span>
            </div>
        `;

        const container = document.getElementById('toastContainer');
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('opacity-0', 'transition-opacity', 'duration-300');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    getToastIcon(type) {
        switch (type) {
            case 'success': return 'check-circle';
            case 'error': return 'exclamation-circle';
            case 'warning': return 'exclamation-triangle';
            default: return 'info-circle';
        }
    }

    getAuthErrorMessage(error) {
        switch (error.code) {
            case 'auth/email-already-in-use':
                return 'Email already in use';
            case 'auth/invalid-email':
                return 'Invalid email address';
            case 'auth/operation-not-allowed':
                return 'Operation not allowed';
            case 'auth/weak-password':
                return 'Password is too weak';
            case 'auth/user-disabled':
                return 'This account has been disabled';
            case 'auth/user-not-found':
                return 'No account found with this email';
            case 'auth/wrong-password':
                return 'Incorrect password';
            default:
                return 'Authentication failed';
        }
    }

    generateId() {
        return 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new CloudStorageApp();
});