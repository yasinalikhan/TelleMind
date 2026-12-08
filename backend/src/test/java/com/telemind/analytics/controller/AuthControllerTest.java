package com.telemind.analytics.controller;

import com.telemind.analytics.controller.AuthController.LoginRequest;
import com.telemind.analytics.controller.AuthController.RegisterRequest;
import com.telemind.analytics.model.DashboardConfig;
import com.telemind.analytics.repository.DashboardRepository;
import com.telemind.analytics.security.JwtTokenProvider;
import com.telemind.analytics.security.User;
import com.telemind.analytics.security.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AuthControllerTest {

    private AuthenticationManager authenticationManager;
    private JwtTokenProvider jwtTokenProvider;
    private UserRepository userRepository;
    private PasswordEncoder passwordEncoder;
    private DashboardRepository dashboardRepository;
    private JdbcTemplate jdbcTemplate;
    private AuthController authController;

    @BeforeEach
    void setUp() {
        authenticationManager = mock(AuthenticationManager.class);
        // Use real JwtTokenProvider with 256-bit test secret
        jwtTokenProvider = new JwtTokenProvider("test-secret-key-must-be-at-least-256-bits-long-for-hmac-sha", 86400000L);
        userRepository = mock(UserRepository.class);
        passwordEncoder = new BCryptPasswordEncoder();
        dashboardRepository = mock(DashboardRepository.class);
        jdbcTemplate = null;

        authController = new AuthController(
                authenticationManager,
                jwtTokenProvider,
                userRepository,
                passwordEncoder,
                dashboardRepository,
                jdbcTemplate
        );
    }

    @Test
    void testLogin_DerivesTenantFromUserWithoutManualSelection() {
        LoginRequest req = new LoginRequest("acme_admin", "pass123");

        User user = new User();
        user.setUsername("acme_admin");
        user.setTenantId("tenant_acme_corp_8812");
        user.setOrganizationName("Acme Telecom Global");

        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenReturn(mock(Authentication.class));
        when(userRepository.findByUsername("acme_admin")).thenReturn(Optional.of(user));

        ResponseEntity<?> response = authController.login(req);

        assertEquals(200, response.getStatusCode().value());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) response.getBody();
        assertNotNull(body);
        assertNotNull(body.get("token"));
        assertEquals("acme_admin", body.get("username"));
        assertEquals("tenant_acme_corp_8812", body.get("tenantId"));
        assertEquals("Acme Telecom Global", body.get("organizationName"));
    }

    @Test
    void testRegister_CreatesNewCustomerTenantAndSeedsWorkspace() {
        RegisterRequest req = new RegisterRequest("new_operator", "securePass99", "Metro Fiber Networks", "admin@metro.com");

        when(userRepository.findByUsername("new_operator")).thenReturn(Optional.empty());

        ResponseEntity<?> response = authController.register(req);

        assertEquals(200, response.getStatusCode().value());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) response.getBody();
        assertNotNull(body);
        assertNotNull(body.get("token"));
        assertEquals("new_operator", body.get("username"));
        assertEquals("Metro Fiber Networks", body.get("organizationName"));
        assertTrue(String.valueOf(body.get("tenantId")).startsWith("tenant_metro_fiber"));

        // Verify starter dashboard was saved
        verify(dashboardRepository, atLeastOnce()).save(any(DashboardConfig.class));
        // Verify user was saved
        verify(userRepository, times(1)).save(any(User.class));
    }

    @Test
    void testRegister_RejectsDuplicateUsername() {
        RegisterRequest req = new RegisterRequest("existing_user", "pass", "Org", null);
        when(userRepository.findByUsername("existing_user")).thenReturn(Optional.of(new User()));

        ResponseEntity<?> response = authController.register(req);
        assertEquals(400, response.getStatusCode().value());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) response.getBody();
        assertTrue(String.valueOf(body.get("error")).contains("already registered"));
    }
}
