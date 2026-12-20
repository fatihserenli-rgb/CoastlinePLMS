package com.coastline.plms;

import org.springframework.boot.SpringApplication;

public class TestPlmsServerApplication {

	public static void main(String[] args) {
		SpringApplication.from(PlmsServerApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
