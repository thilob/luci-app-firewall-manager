pipeline {
    agent { label 'openwrt-lab' }
    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timeout(time: 60, unit: 'MINUTES')
    }
    stages {
        stage('Checkout') {
            steps {
                deleteDir()
                checkout scm
                script {
                    env.GIT_COMMIT = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
                }
            }
        }
        stage('Tests and OpenWrt SDK') {
            steps {
                sh 'tools/ci-build'
            }
        }
        stage('Archive test packages') {
            steps {
                archiveArtifacts artifacts: '.lab/artifacts/*', fingerprint: true
            }
        }
    }
}
