package com.telemind.analytics.controller;

import com.telemind.analytics.model.DashboardConfig;
import com.telemind.analytics.repository.DashboardRepository;
import com.telemind.analytics.security.JwtTokenProvider;
import com.telemind.analytics.security.User;
import com.telemind.analytics.security.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);

    private final AuthenticationManager authenticationManager;
    private final JwtTokenProvider jwtTokenProvider;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final DashboardRepository dashboardRepository;
    private final JdbcTemplate jdbcTemplate;

    @Autowired
    public AuthController(
            AuthenticationManager authenticationManager,
            JwtTokenProvider jwtTokenProvider,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            DashboardRepository dashboardRepository,
            JdbcTemplate jdbcTemplate) {
        this.authenticationManager = authenticationManager;
        this.jwtTokenProvider = jwtTokenProvider;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.dashboardRepository = dashboardRepository;
        this.jdbcTemplate = jdbcTemplate;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request) {
        try {
            // Validate input
            if (request.username() == null || request.username().isBlank() ||
                request.password() == null || request.password().isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Username and password are required"));
            }

            String trimmedUsername = request.username().trim();

            // Authenticate using BCrypt via DaoAuthenticationProvider
            Authentication auth = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(trimmedUsername, request.password())
            );

            // Fetch user and tenant info from database
            Optional<User> userOpt = userRepository.findByUsername(trimmedUsername);
            String tenantId = userOpt.map(User::getTenantId).orElse("tenant_1");
            String orgName = userOpt.map(User::getOrganizationName).filter(o -> !o.isBlank()).orElse(trimmedUsername);

            // Generate JWT token containing the tenant ID
            String token = jwtTokenProvider.generateToken(trimmedUsername, tenantId);
            log.info("Login successful for user: {} (tenant: {}, org: {})", trimmedUsername, tenantId, orgName);

            return ResponseEntity.ok(Map.of(
                "token", token,
                "username", trimmedUsername,
                "tenantId", tenantId,
                "organizationName", orgName
            ));

        } catch (BadCredentialsException e) {
            log.warn("Failed login attempt for user: {}", request.username());
            return ResponseEntity.status(401).body(Map.of("error", "Invalid username or password"));
        } catch (Exception e) {
            log.error("Login error for user: {}", request.username(), e);
            return ResponseEntity.internalServerError().body(Map.of("error", "Authentication failed: " + e.getMessage()));
        }
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request) {
        try {
            if (request.username() == null || request.username().isBlank() ||
                request.password() == null || request.password().isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Username and password are required."));
            }

            String trimmedUsername = request.username().trim();

            if (userRepository.findByUsername(trimmedUsername).isPresent()) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "Username '" + trimmedUsername + "' is already registered. Please sign in or use another username."
                ));
            }

            String orgName = (request.organizationName() != null && !request.organizationName().isBlank())
                    ? request.organizationName().trim()
                    : trimmedUsername + " Telecom";

            // Generate a unique tenant slug
            String slug = orgName.toLowerCase().replaceAll("[^a-z0-9]", "_").replaceAll("_+", "_");
            if (slug.length() > 16) slug = slug.substring(0, 16);
            String tenantId = "tenant_" + slug + "_" + UUID.randomUUID().toString().substring(0, 4);

            // Create and save User
            User user = new User();
            user.setUsername(trimmedUsername);
            user.setPassword(passwordEncoder.encode(request.password()));
            user.setRole("ROLE_ADMIN");
            user.setTenantId(tenantId);
            user.setOrganizationName(orgName);
            user.setEnabled(true);
            userRepository.save(user);

            log.info("Registered new customer user: {} (Tenant: {}, Org: {})", trimmedUsername, tenantId, orgName);

            // Seed initial starter environment for this new customer
            seedStarterDataForTenant(tenantId, orgName);

            // Generate JWT token
            String token = jwtTokenProvider.generateToken(trimmedUsername, tenantId);

            return ResponseEntity.ok(Map.of(
                "token", token,
                "username", trimmedUsername,
                "tenantId", tenantId,
                "organizationName", orgName,
                "message", "Account created successfully! Welcome to " + orgName + "."
            ));

        } catch (Exception e) {
            log.error("Registration error for user: {}", request.username(), e);
            return ResponseEntity.internalServerError().body(Map.of("error", "Registration failed: " + e.getMessage()));
        }
    }

    private void seedStarterDataForTenant(String tenantId, String orgName) {
        try {
            // Seed starter dashboard
            DashboardConfig starterDb = new DashboardConfig();
            starterDb.setName("Executive Overview - " + orgName);
            starterDb.setTenantId(tenantId);
            starterDb.setLayoutConfig("""
            {
              "title": "{{orgName}} - Executive Intelligence",
              "description": "Live workspace connected to your network & database",
              "components": [
                {
                  "id": "kpi-welcome-1",
                  "type": "KPI",
                  "props": { "label": "Active Status", "value": "CONNECTED", "unit": "", "change": "+100%", "positive": true },
                  "layout": { "colSpan": 4, "height": 130 }
                },
                {
                  "id": "kpi-welcome-2",
                  "type": "KPI",
                  "props": { "label": "Primary Database", "value": "Ready", "unit": "", "change": "BYODB Ready", "positive": true },
                  "layout": { "colSpan": 4, "height": 130 }
                },
                {
                  "id": "kpi-welcome-3",
                  "type": "KPI",
                  "props": { "label": "Autonomous AI Agent", "value": "STANDBY", "unit": "", "change": "24/7 Scanning", "positive": true },
                  "layout": { "colSpan": 4, "height": 130 }
                }
              ]
            }
            """.replace("{{orgName}}", orgName));
            dashboardRepository.save(starterDb);

            if (jdbcTemplate != null) {
                // Seed initial sample telemetry so queries work immediately
                jdbcTemplate.update("""
                    INSERT INTO subscriber (msisdn, region, plan, status, recharge_amount, signup_date, tenant_id) VALUES
                    ('+93799100101', 'Kabul', 'Postpaid Enterprise', 'Active', 1850.00, '2025-01-15', ?),
                    ('+93799100102', 'Herat', 'Prepaid Monthly', 'Active', 650.00, '2025-02-10', ?),
                    ('+93799100103', 'Mazar-e-Sharif', 'Prepaid Monthly', 'Active', 500.00, '2025-03-05', ?),
                    ('+93799100104', 'Kandahar', 'Prepaid Daily', 'Inactive', 50.00, '2025-04-01', ?),
                    ('+93799100105', 'Jalalabad', 'Postpaid Corporate', 'Active', 2200.00, '2024-12-20', ?)
                    ON CONFLICT DO NOTHING
                """, tenantId, tenantId, tenantId, tenantId, tenantId);

                jdbcTemplate.update("""
                    INSERT INTO revenue (date, region, amount, category, tenant_id) VALUES
                    ('2026-06-25', 'Kabul', 6200.00, 'Data', ?),
                    ('2026-06-26', 'Herat', 4100.00, 'Voice', ?),
                    ('2026-06-27', 'Mazar-e-Sharif', 5300.00, 'Data', ?)
                    ON CONFLICT DO NOTHING
                """, tenantId, tenantId, tenantId);

                jdbcTemplate.update("""
                    INSERT INTO usage (tower, region, data_mb, voice_minutes, timestamp, tenant_id) VALUES
                    ('TWR-01', 'Kabul', 15420.50, 480, NOW(), ?),
                    ('TWR-02', 'Herat', 9850.00, 310, NOW(), ?)
                    ON CONFLICT DO NOTHING
                """, tenantId, tenantId);
            }

            log.info("Seeded starter environment for new tenant: {}", tenantId);
        } catch (Exception e) {
            log.warn("Non-fatal: could not seed starter data for tenant {}: {}", tenantId, e.getMessage());
        }
    }

    public record LoginRequest(String username, String password) {}
    public record RegisterRequest(String username, String password, String organizationName, String email) {}
}
