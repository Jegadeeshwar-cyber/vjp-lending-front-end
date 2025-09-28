// --- CONFIGURATION ---
const API_URL = 'http://localhost:5000/api'; // Your backend server URL

// --- GLOBAL STATE ---
let currentUser = null;
let currentKYCStep = 1;
let selectedLoanForInvestment = null;

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', initializeApp);

async function initializeApp() {
    setupEventListeners();
    const token = localStorage.getItem('token');

    if (token) {
        await getLoggedInUser(token);
    }

    if (currentUser) {
        updateNavigationForLoggedInUser();
        showDashboardForRole(currentUser.role);
    } else {
        showSection('landing');
    }
}

function setupEventListeners() {
    document.getElementById('navToggle').addEventListener('click', toggleMobileNav);
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    document.getElementById('registerForm').addEventListener('submit', handleRegister);
    document.getElementById('loanApplicationForm').addEventListener('submit', handleLoanApplication);
    document.getElementById('investmentForm').addEventListener('submit', handleInvestment);
    document.getElementById('loanAmount').addEventListener('input', calculateLoanDetails);
    document.getElementById('loanCategory').addEventListener('change', calculateLoanDetails);
    document.getElementById('loanTenure').addEventListener('change', calculateLoanDetails);
    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('click', (e) => (e.target === modal) && closeModal(modal.id));
    });
}


// --- API HELPER FUNCTION ---
async function apiRequest(endpoint, method = 'GET', body = null, needsAuth = true) {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem('token');
    if (needsAuth && token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const config = { method, headers };
    if (body) {
        config.body = JSON.stringify(body);
    }

    try {
        const response = await fetch(`${API_URL}${endpoint}`, config);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'An API error occurred');
        }
        return data;
    } catch (error) {
        console.error('API Request Error:', error.message);
        showToast(error.message, 'error');
        throw error; // Re-throw to be caught by calling function if needed
    }
}


// --- NAVIGATION & UI ---
function toggleMobileNav() {
    document.getElementById('navMenu').classList.toggle('active');
}

function showSection(sectionId) {
    document.querySelectorAll('.section').forEach(section => section.classList.remove('active'));
    const targetSection = document.getElementById(sectionId);
    if (targetSection) targetSection.classList.add('active');
    document.getElementById('navMenu').classList.remove('active');
}

function updateNavigationForLoggedInUser() {
    if (currentUser) {
        document.getElementById('loginLink').style.display = 'none';
        document.getElementById('userMenu').style.display = 'flex';
        document.getElementById('userName').textContent = currentUser.name;
        document.getElementById('userRole').textContent = currentUser.role.toUpperCase();
    } else {
        document.getElementById('loginLink').style.display = 'block';
        document.getElementById('userMenu').style.display = 'none';
    }
}

function showDashboardForRole(role) {
    switch (role) {
        case 'admin':
            showSection('adminDashboard');
            loadAdminDashboard();
            break;
        case 'borrower':
        case 'lender':
            if (!currentUser.kycVerified) {
                showSection('kycSection');
                initializeKYC();
            } else {
                const dashboardId = role === 'borrower' ? 'borrowerDashboard' : 'lenderDashboard';
                showSection(dashboardId);
                if (role === 'borrower') loadBorrowerDashboard();
                if (role === 'lender') loadLenderDashboard();
            }
            break;
    }
}

// --- AUTHENTICATION ---
async function getLoggedInUser(token) {
    try {
        localStorage.setItem('token', token);
        const result = await apiRequest('/auth/me');
        currentUser = result.data;
    } catch (error) {
        console.error("Failed to fetch user data:", error);
        logout(); // If token is invalid, log out
    }
}

async function handleLogin(e) {
    e.preventDefault();
    const body = {
        username: e.target.loginUsername.value,
        password: e.target.loginPassword.value,
        role: e.target.loginRole.value
    };
    try {
        const result = await apiRequest('/auth/login', 'POST', body, false);
        localStorage.setItem('token', result.token);
        currentUser = result.user;
        
        closeModal('loginModal');
        updateNavigationForLoggedInUser();
        showDashboardForRole(currentUser.role);
        showToast('Login successful!', 'success');
        e.target.reset();
    } catch (error) {
        // Error toast is shown by apiRequest
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const body = {
        name: e.target.registerName.value,
        email: e.target.registerEmail.value,
        username: e.target.registerUsername.value,
        phone: e.target.registerPhone.value,
        password: e.target.registerPassword.value,
        role: e.target.registerRole.value
    };
    try {
        await apiRequest('/auth/register', 'POST', body, false);
        showToast('Registration successful! Please login.', 'success');
        closeModal('registerModal');
        showLoginModal();
        e.target.reset();
    } catch (error) {
        // Error toast is shown by apiRequest
    }
}

function logout() {
    currentUser = null;
    localStorage.removeItem('token');
    updateNavigationForLoggedInUser();
    showSection('landing');
    showToast('Logged out successfully!', 'success');
}


// --- DASHBOARDS ---
async function loadAdminDashboard() {
    try {
        const stats = await apiRequest('/admin/stats');
        document.getElementById('adminTotalUsers').textContent = stats.data.totalUsers.toLocaleString();
        document.getElementById('adminActiveBorrowers').textContent = stats.data.activeBorrowers;
        document.getElementById('adminActiveLenders').textContent = stats.data.activeLenders;
        document.getElementById('adminKycRate').textContent = stats.data.kycCompletionRate + '%';

        const users = await apiRequest('/admin/users');
        const usersList = document.getElementById('adminUsersList');
        usersList.innerHTML = users.data.map(user => `
            <div class="user-item">
                <div class="user-info-item">
                    <div class="user-name-item">${user.name}</div>
                    <div class="user-email-item">${user.email} • ${user.role}</div>
                </div>
                <div class="status ${getKYCStatusClass(user.kycStatus)}">${user.kycStatus}</div>
            </div>
        `).join('');
    } catch (error) {
        showToast('Failed to load admin data.', 'error');
    }
}

async function loadBorrowerDashboard() {
    document.getElementById('borrowerCreditScore').textContent = currentUser.creditScore || 'N/A';
    const kycStatusEl = document.getElementById('borrowerKycStatus');
    kycStatusEl.innerHTML = `<span class="status ${getKYCStatusClass(currentUser.kycStatus)}">${getKYCStatusText(currentUser.kycStatus)}</span>`;
    
    try {
        const result = await apiRequest('/users/dashboard');
        const loansList = document.getElementById('borrowerLoans');
        if (result.data.loans.length === 0) {
            loansList.innerHTML = '<p class="text-center">No loan applications found. Apply for your first loan!</p>';
            return;
        }
        loansList.innerHTML = result.data.loans.map(loan => `
            <div class="loan-item">
                 <div class="loan-header">
                    <div>
                        <div class="loan-title">${loan.category}</div>
                        <div class="loan-amount">₹${loan.amount.toLocaleString()}</div>
                    </div>
                    <div class="status ${getLoanStatusClass(loan.status)}">${getLoanStatusText(loan.status)}</div>
                </div>
                <div class="loan-details">
                    <div class="loan-detail"><span>Interest Rate</span><span>${loan.interestRate}%</span></div>
                    <div class="loan-detail"><span>Tenure</span><span>${loan.tenure} months</span></div>
                    <div class="loan-detail"><span>Monthly EMI</span><span>₹${loan.monthlyEMI}</span></div>
                    <div class="loan-detail"><span>Risk Grade</span><span class="risk-grade risk-grade--${loan.riskGrade.toLowerCase().replace('+', '')}">${loan.riskGrade}</span></div>
                </div>
                ${(loan.status === 'approved' || loan.status === 'partially_funded') ? `
                    <div class="loan-progress">
                        <div class="progress-bar"><div class="progress-fill" style="width: ${(loan.fundedAmount / loan.requiredAmount) * 100}%"></div></div>
                        <div class="progress-text">
                            <span>₹${loan.fundedAmount.toLocaleString()} funded</span>
                            <span>₹${loan.requiredAmount.toLocaleString()} required</span>
                        </div>
                    </div>
                ` : ''}
                 <div class="loan-details" style="margin-top: 16px; border-top: 1px solid #e0e0e0; padding-top: 16px;">
                    <div style="grid-column: 1 / -1;"><strong>Purpose:</strong> ${loan.purpose}</div>
                </div>
            </div>
        `).join('');
    } catch (error) {
        showToast('Failed to load your loans.', 'error');
    }
}

async function loadLenderDashboard() {
    try {
        const dashboardData = await apiRequest('/users/dashboard');
        document.getElementById('lenderTotalInvested').textContent = `₹${dashboardData.data.totalInvested.toLocaleString()}`;
        document.getElementById('lenderMonthlyReturns').textContent = `₹${dashboardData.data.totalReturns.toLocaleString()}`;
        
        loadLenderInvestments(dashboardData.data.investments);
        await loadInvestmentOpportunities();
    } catch (error) {
         showToast('Failed to load lender data.', 'error');
    }
}

async function loadInvestmentOpportunities() {
    const opportunitiesList = document.getElementById('lenderOpportunities');
    try {
        const result = await apiRequest('/loans/opportunities');
        if (result.data.length === 0) {
            opportunitiesList.innerHTML = '<p class="text-center">No investment opportunities available.</p>';
            return;
        }
        opportunitiesList.innerHTML = result.data.map(loan => {
             const remainingAmount = loan.requiredAmount - loan.fundedAmount;
             return `
                <div class="loan-item">
                    <div class="loan-header">
                        <div>
                            <div class="loan-title">${loan.borrowerName}</div>
                            <div class="loan-amount">₹${remainingAmount.toLocaleString()}</div>
                        </div>
                        <div class="risk-grade risk-grade--${loan.riskGrade.toLowerCase().replace('+', '')}">${loan.riskGrade}</div>
                    </div>
                    <div class="loan-details">
                        <div class="loan-detail"><span>Category</span><span>${loan.category}</span></div>
                        <div class="loan-detail"><span>Interest Rate</span><span>${loan.interestRate}%</span></div>
                        <div class="loan-detail"><span>Tenure</span><span>${loan.tenure} months</span></div>
                        <div class="loan-detail"><span>Total Amount</span><span>₹${loan.requiredAmount.toLocaleString()}</span></div>
                    </div>
                    <div class="loan-progress">
                        <div class="progress-bar"><div class="progress-fill" style="width: ${(loan.fundedAmount / loan.requiredAmount) * 100}%"></div></div>
                        <div class="progress-text">
                            <span>₹${loan.fundedAmount.toLocaleString()} funded</span>
                            <span>₹${loan.requiredAmount.toLocaleString()} total</span>
                        </div>
                    </div>
                    <div class="loan-actions">
                        <button class="btn btn-primary btn-sm" onclick='showInvestmentModal(${JSON.stringify(loan)})'>
                            <i class="fas fa-plus"></i> Invest
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    } catch (error) {
        opportunitiesList.innerHTML = '<p class="text-center text-danger">Could not load opportunities.</p>';
    }
}

function loadLenderInvestments(investments) {
    const investmentsList = document.getElementById('lenderInvestments');
    if (investments.length === 0) {
        investmentsList.innerHTML = '<p class="text-center">No investments made yet.</p>';
        return;
    }
    investmentsList.innerHTML = investments.map(transaction => `
        <div class="investment-item">
            <div class="investment-info">
                <div class="investment-borrower">${transaction.borrowerName}</div>
                <div class="investment-details">${transaction.interestRate}% • ${transaction.tenure} months</div>
                <div class="investment-details">Invested on ${new Date(transaction.date).toLocaleDateString()}</div>
            </div>
            <div class="investment-amount">₹${transaction.amount.toLocaleString()}</div>
        </div>
    `).join('');
}


// --- KYC PROCESS ---
function initializeKYC() {
    currentKYCStep = 1;
    updateKYCSteps();
    if (currentUser) {
        document.getElementById('kycFullName').value = currentUser.name || '';
        document.getElementById('kycPhone').value = currentUser.phone || '';
    }
}

function nextKYCStep(step) {
    if (step === 2 && !document.getElementById('kycPersonalForm').checkValidity()) {
        showToast('Please fill all required fields', 'error');
        return;
    }
    currentKYCStep = step;
    updateKYCSteps();
}

function updateKYCSteps() {
    document.querySelectorAll('.step').forEach((step, index) => {
        const stepNum = index + 1;
        step.classList.remove('active', 'completed');
        if (stepNum === currentKYCStep) step.classList.add('active');
        else if (stepNum < currentKYCStep) step.classList.add('completed');
    });
    document.querySelectorAll('.kyc-step').forEach((step, index) => {
        step.classList.toggle('active', index + 1 === currentKYCStep);
    });
}

async function verifyPAN() {
    const panNumber = document.getElementById('kycPanNumber').value.toUpperCase();
    if (!panNumber || panNumber.length !== 10) {
        showToast('Please enter a valid 10-digit PAN number', 'error');
        return;
    }
    try {
        const result = await apiRequest('/users/kyc/pan', 'POST', { panNumber });
        const panData = result.data;
        const resultDiv = document.getElementById('panVerificationResult');
        resultDiv.style.display = 'block';
        resultDiv.innerHTML = `
            <h4>PAN Verification Successful</h4>
            <div class="details-grid" style="margin-top: 16px;">
                <div class="detail-item"><span>CIBIL Score</span><span>${panData.cibilScore}</span></div>
                <div class="detail-item"><span>Credit History</span><span>${panData.creditHistory}</span></div>
            </div>
            <button type="button" class="btn btn-primary mt-16" onclick="nextKYCStep(3)">Continue to OTP</button>
        `;
        // Update local currentUser object with new score
        currentUser.panNumber = panData.panNumber;
        currentUser.creditScore = panData.cibilScore;

    } catch (error) {
        showToast('PAN number not found. Try: ABCDE1234F or FGHIJ5678K', 'error');
    }
}

function sendOTP() {
    showToast('OTP sent to your registered mobile number. Use: 123456', 'info');
}

async function verifyOTP() {
    const otp = document.getElementById('kycOtp').value;
    try {
        const result = await apiRequest('/users/kyc/otp', 'POST', { otp });
        // Update user data from response
        currentUser = result.data;
        nextKYCStep(4);
    } catch (error) {
        showToast('Invalid OTP. Please try again. (Use: 123456)', 'error');
    }
}

function completedKYC() {
    showToast('KYC verification completed successfully!', 'success');
    showDashboardForRole(currentUser.role);
}


// --- LOANS & INVESTMENTS ---
async function handleLoanApplication(e) {
    e.preventDefault();
    const body = {
        categoryId: parseInt(e.target.loanCategory.value),
        amount: parseInt(e.target.loanAmount.value),
        tenure: parseInt(e.target.loanTenure.value),
        purpose: e.target.loanPurpose.value
    };
    try {
        await apiRequest('/loans/apply', 'POST', body);
        closeModal('loanApplicationModal');
        showToast('Loan application submitted successfully!', 'success');
        loadBorrowerDashboard(); // Refresh dashboard
        e.target.reset();
        document.getElementById('loanDetails').style.display = 'none';
    } catch (error) {
        // Error toast shown by API helper
    }
}

function showInvestmentModal(loan) {
    selectedLoanForInvestment = loan;
    const remainingAmount = loan.requiredAmount - loan.fundedAmount;
    
    document.getElementById('investmentDetails').innerHTML = `
        <h4>${loan.borrowerName} - ${loan.category}</h4>
        <div class="details-grid">
            <div class="detail-item"><span>Remaining</span><span>₹${remainingAmount.toLocaleString()}</span></div>
            <div class="detail-item"><span>Interest Rate</span><span>${loan.interestRate}%</span></div>
            <div class="detail-item"><span>Tenure</span><span>${loan.tenure} months</span></div>
            <div class="detail-item"><span>Risk Grade</span><span class="risk-grade risk-grade--${loan.riskGrade.toLowerCase().replace('+', '')}">${loan.riskGrade}</span></div>
        </div>
        <div style="margin: 16px 0; padding: 16px; background: #f9f9f9; border-radius: 8px;">
            <strong>Purpose:</strong> ${loan.purpose}
        </div>
    `;
    
    const investmentAmountInput = document.getElementById('investmentAmount');
    investmentAmountInput.max = remainingAmount;
    investmentAmountInput.value = '';
    document.getElementById('expectedReturn').textContent = '₹0';
    
    document.getElementById('investmentModal').classList.remove('hidden');

    investmentAmountInput.oninput = function() {
        const amount = parseInt(this.value) || 0;
        const monthlyReturn = (amount * loan.interestRate / 100 / 12);
        document.getElementById('expectedReturn').textContent = '₹' + Math.round(monthlyReturn).toLocaleString();
    };
}


async function handleInvestment(e) {
    e.preventDefault();
    const amount = parseInt(document.getElementById('investmentAmount').value);
    
    if (!amount || amount <= 0) {
        showToast('Please enter a valid investment amount', 'error');
        return;
    }
    
    try {
        await apiRequest(`/loans/${selectedLoanForInvestment._id}/invest`, 'POST', { amount });
        closeModal('investmentModal');
        showToast('Investment successful!', 'success');
        loadLenderDashboard(); // Refresh dashboard
        e.target.reset();
        selectedLoanForInvestment = null;
    } catch (error) {
        // Error toast shown by API helper
    }
}


// --- UTILITY & MODAL FUNCTIONS ---
// (These functions remain largely the same, no API calls needed)

function showLoginModal() {
    closeModal('registerModal');
    document.getElementById('loginModal').classList.remove('hidden');
}

function showRegisterModal() {
    closeModal('loginModal');
    document.getElementById('registerModal').classList.remove('hidden');
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('hidden');
}

function showLoanApplication() {
    document.getElementById('loanApplicationModal').classList.remove('hidden');
}

function showEMICalculator() {
    document.getElementById('emiCalculatorModal').classList.remove('hidden');
}

function calculateLoanDetails() {
    // This function can remain client-side for immediate feedback
    // NOTE: The final calculation is still done on the backend for security.
    const amount = parseInt(document.getElementById('loanAmount').value);
    const tenure = parseInt(document.getElementById('loanTenure').value);
    if (!amount || !tenure || !currentUser) return;

    // Simplified calculation for UI purposes
    const baseRate = 12; // Example rate
    const riskPremium = currentUser.creditScore ? (800 - currentUser.creditScore) / 100 : 2;
    const interestRate = baseRate + riskPremium;
    const monthlyRate = interestRate / 100 / 12;
    const emi = (amount * monthlyRate * Math.pow(1 + monthlyRate, tenure)) / (Math.pow(1 + monthlyRate, tenure) - 1);
    const totalAmount = emi * tenure;
    const riskGrade = currentUser.creditScore >= 750 ? 'A' : currentUser.creditScore >= 650 ? 'B' : 'C';

    document.getElementById('calculatedRate').textContent = interestRate.toFixed(1) + '%';
    document.getElementById('calculatedEMI').textContent = '₹' + Math.round(emi).toLocaleString();
    document.getElementById('calculatedTotal').textContent = '₹' + Math.round(totalAmount).toLocaleString();
    document.getElementById('calculatedRisk').textContent = riskGrade;
    document.getElementById('loanDetails').style.display = 'block';
}

function calculateEMI() {
    const amount = parseFloat(document.getElementById('emiAmount').value);
    const rate = parseFloat(document.getElementById('emiRate').value);
    const tenure = parseInt(document.getElementById('emiTenure').value);
    if (!amount || !rate || !tenure) return;

    const monthlyRate = rate / 100 / 12;
    const emi = (amount * monthlyRate * Math.pow(1 + monthlyRate, tenure)) / (Math.pow(1 + monthlyRate, tenure) - 1);
    const totalAmount = emi * tenure;
    const totalInterest = totalAmount - amount;
    
    document.getElementById('emiMonthly').textContent = '₹' + Math.round(emi).toLocaleString();
    document.getElementById('emiInterest').textContent = '₹' + Math.round(totalInterest).toLocaleString();
    document.getElementById('emiTotal').textContent = '₹' + Math.round(totalAmount).toLocaleString();
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.querySelector('#toastMessage').textContent = message;
    const icon = toast.querySelector('#toastIcon');
    
    toast.className = `toast ${type}`;
    switch(type) {
        case 'success': icon.innerHTML = '<i class="fas fa-check-circle"></i>'; break;
        case 'error': icon.innerHTML = '<i class="fas fa-exclamation-circle"></i>'; break;
        case 'warning': icon.innerHTML = '<i class="fas fa-exclamation-triangle"></i>'; break;
        default: icon.innerHTML = '<i class="fas fa-info-circle"></i>';
    }
    
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3000);
}

function getKYCStatusClass(status) {
    return { completed: 'status--success', in_progress: 'status--warning', pending: 'status--info' }[status] || 'status--info';
}

function getKYCStatusText(status) {
    return { completed: 'KYC Verified', in_progress: 'KYC In Progress', pending: 'KYC Pending' }[status] || 'KYC Pending';
}

function getLoanStatusClass(status) {
    return { funded: 'status--success', approved: 'status--info', partially_funded: 'status--warning' }[status] || 'status--info';
}

function getLoanStatusText(status) {
    return { funded: 'Funded', approved: 'Approved', partially_funded: 'Partially Funded', pending: 'Under Review', rejected: 'Rejected' }[status] || status;
}