package com.healthcheck.security;

import com.healthcheck.domain.User;
import lombok.Getter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

@Getter
public class SecurityUser implements UserDetails {

    private final Long id;
    private final String login;
    private final String passwordHash;
    private final Integer credentialVersion;
    private final String displayName;
    private final String role;
    private final boolean enabled;

    public SecurityUser(Long id, String login, String passwordHash, Integer credentialVersion,
                        String displayName, String role, boolean enabled) {
        this.id = id;
        this.login = login;
        this.passwordHash = passwordHash;
        this.credentialVersion = credentialVersion;
        this.displayName = displayName;
        this.role = role;
        this.enabled = enabled;
    }

    public static SecurityUser from(User user) {
        return new SecurityUser(user.getId(), user.getLogin(), user.getPasswordHash(),
                user.getCredentialVersion(), user.getDisplayName(), user.getRole(),
                Boolean.TRUE.equals(user.getEnabled()));
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + role));
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return login;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return enabled;
    }
}
