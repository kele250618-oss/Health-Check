package com.healthcheck.ext.service;

public class ExtModelUnavailableException extends RuntimeException {
    public ExtModelUnavailableException(String message) {
        super(message);
    }
}