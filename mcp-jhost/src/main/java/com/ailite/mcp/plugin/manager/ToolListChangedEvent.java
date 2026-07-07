package com.ailite.mcp.plugin.manager;

import org.springframework.context.ApplicationEvent;

public class ToolListChangedEvent extends ApplicationEvent {
    public ToolListChangedEvent(Object source) {
        super(source);
    }
}
